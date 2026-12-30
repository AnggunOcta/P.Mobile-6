-- ============================================================================
-- Sewakuy Migration: Alur Sewa, Hak Akses Admin, Verifikasi KTP Privat,
-- Reservasi Atomik, Jatuh Tempo, Pengembalian, Sengketa & Ulasan
-- Tanggal: 2026-12-30
-- Catatan: Jalankan di lingkungan UJI terlebih dahulu sebelum produksi.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. TABEL app_users & PROTEKSI ROLE ADMIN SERVER-SIDE
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.app_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_id UUID UNIQUE,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL DEFAULT 'Pengguna',
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  warning_count INTEGER NOT NULL DEFAULT 0 CHECK (warning_count >= 0),
  last_warning_reason TEXT,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.app_users
  ADD COLUMN IF NOT EXISTS auth_id UUID,
  ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'user',
  ADD COLUMN IF NOT EXISTS is_blocked BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS warning_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_warning_reason TEXT,
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_app_users_auth_id
  ON public.app_users (auth_id)
  WHERE auth_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_app_users_email_lower
  ON public.app_users (LOWER(email));

-- Helper server-side untuk memeriksa apakah pengguna login adalah Admin sah
CREATE OR REPLACE FUNCTION public.is_sewakuy_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.app_users u
    WHERE u.auth_id = auth.uid()
      AND u.role = 'admin'
      AND u.is_blocked = FALSE
  );
$$;

-- Trigger anti-eskalasi: klien biasa tidak boleh mengubah role, is_blocked, atau warning_count sendiri
CREATE OR REPLACE FUNCTION public.protect_app_users_privileged_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_is_admin BOOLEAN;
BEGIN
  -- Izinkan proses server/service_role (auth.uid() IS NULL) atau admin terverifikasi
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  caller_is_admin := public.is_sewakuy_admin();

  IF TG_OP = 'INSERT' THEN
    IF NOT caller_is_admin THEN
      NEW.role := 'user';
      NEW.is_blocked := FALSE;
      NEW.warning_count := 0;
      NEW.last_warning_reason := NULL;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NOT caller_is_admin THEN
      NEW.role := OLD.role;
      NEW.is_blocked := OLD.is_blocked;
      NEW.warning_count := OLD.warning_count;
      NEW.last_warning_reason := OLD.last_warning_reason;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_app_users ON public.app_users;
CREATE TRIGGER trg_protect_app_users
  BEFORE INSERT OR UPDATE ON public.app_users
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_app_users_privileged_fields();

-- Trigger otomatis saat user baru mendaftar lewat Supabase Auth -> selalu role = 'user'
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.app_users (auth_id, email, name, role, is_blocked, warning_count, created_at)
  VALUES (
    NEW.id,
    LOWER(COALESCE(NEW.email, '')),
    COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''), SPLIT_PART(COALESCE(NEW.email, 'pengguna'), '@', 1)),
    'user',
    FALSE,
    0,
    NOW()
  )
  ON CONFLICT (email) DO UPDATE
    SET auth_id = COALESCE(public.app_users.auth_id, EXCLUDED.auth_id);
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. TABEL owner_listings (Iklan Pemilik & Ketersediaan Unit)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.owner_listings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID,
  owner_email TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  owner_push_token TEXT,
  name TEXT NOT NULL,
  category_id TEXT NOT NULL,
  price_per_day NUMERIC(12, 0) NOT NULL CHECK (price_per_day > 0),
  pickup_location TEXT NOT NULL,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  photo_url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  availability TEXT NOT NULL DEFAULT 'Aktif' CHECK (availability IN ('Aktif', 'Sedang Disewa', 'Rusak / Perawatan')),
  discount_percent INTEGER NOT NULL DEFAULT 0 CHECK (discount_percent BETWEEN 0 AND 80),
  moderation_note TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.owner_listings
  ADD COLUMN IF NOT EXISTS owner_id UUID,
  ADD COLUMN IF NOT EXISTS owner_push_token TEXT,
  ADD COLUMN IF NOT EXISTS availability TEXT DEFAULT 'Aktif',
  ADD COLUMN IF NOT EXISTS discount_percent INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS moderation_note TEXT,
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_owner_listings_owner_id ON public.owner_listings (owner_id);
CREATE INDEX IF NOT EXISTS idx_owner_listings_status ON public.owner_listings (status);

-- ----------------------------------------------------------------------------
-- 3. TABEL rentals (Pesanan, Pembayaran, Serah Terima, Jatuh Tempo, Pengembalian)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rentals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  owner_id UUID,
  owner_email TEXT,
  owner_name TEXT,
  renter_name TEXT,
  renter_email TEXT,
  item_id TEXT NOT NULL,
  name TEXT NOT NULL,
  image_seed TEXT,
  image_url TEXT,
  category_name TEXT NOT NULL DEFAULT 'Umum',
  price_per_day NUMERIC(12, 0) NOT NULL CHECK (price_per_day >= 0),
  agreed_original_price NUMERIC(12, 0),
  agreed_discount_percent INTEGER NOT NULL DEFAULT 0,
  duration_days INTEGER NOT NULL CHECK (duration_days BETWEEN 1 AND 365),
  total_price NUMERIC(12, 0) NOT NULL CHECK (total_price >= 0),
  receipt_number TEXT UNIQUE,
  idempotency_key TEXT UNIQUE,
  order_status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (
    order_status IN (
      'pending_verification',
      'ktp_rejected',
      'pending_owner',
      'awaiting_payment',
      'ready_for_pickup',
      'active',
      'return_requested',
      'disputed',
      'completed',
      'rejected',
      'cancelled',
      'expired'
    )
  ),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (
    payment_status IN (
      'unpaid',
      'pending_confirmation',
      'paid',
      'failed',
      'expired',
      'refund_pending',
      'refunded'
    )
  ),
  payment_reference TEXT,
  payment_method TEXT,
  payment_expires_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  scheduled_start_at TIMESTAMPTZ,
  scheduled_end_at TIMESTAMPTZ,
  owner_handover_at TIMESTAMPTZ,
  renter_received_at TIMESTAMPTZ,
  actual_handover_at TIMESTAMPTZ,
  due_at TIMESTAMPTZ,
  return_requested_at TIMESTAMPTZ,
  physical_received_at TIMESTAMPTZ,
  inspected_at TIMESTAMPTZ,
  before_video_url TEXT,
  before_video_at TIMESTAMPTZ,
  after_video_url TEXT,
  after_video_at TIMESTAMPTZ,
  dispute_status TEXT NOT NULL DEFAULT 'none' CHECK (dispute_status IN ('none', 'open', 'reviewed', 'resolved')),
  dispute_reason TEXT,
  refund_status TEXT NOT NULL DEFAULT 'none' CHECK (refund_status IN ('none', 'needed', 'completed')),
  rejection_reason TEXT,
  cancellation_reason TEXT,
  agreed_terms BOOLEAN NOT NULL DEFAULT FALSE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.rentals
  ADD COLUMN IF NOT EXISTS owner_id UUID,
  ADD COLUMN IF NOT EXISTS owner_email TEXT,
  ADD COLUMN IF NOT EXISTS owner_name TEXT,
  ADD COLUMN IF NOT EXISTS renter_name TEXT,
  ADD COLUMN IF NOT EXISTS renter_email TEXT,
  ADD COLUMN IF NOT EXISTS agreed_original_price NUMERIC(12, 0),
  ADD COLUMN IF NOT EXISTS agreed_discount_percent INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS receipt_number TEXT,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS order_status TEXT DEFAULT 'pending_verification',
  ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'unpaid',
  ADD COLUMN IF NOT EXISTS payment_reference TEXT,
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS payment_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS scheduled_start_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS scheduled_end_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS owner_handover_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS renter_received_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS actual_handover_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS due_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS return_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS physical_received_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS inspected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS before_video_url TEXT,
  ADD COLUMN IF NOT EXISTS before_video_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS after_video_url TEXT,
  ADD COLUMN IF NOT EXISTS after_video_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS dispute_status TEXT DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS dispute_reason TEXT,
  ADD COLUMN IF NOT EXISTS refund_status TEXT DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS cancellation_reason TEXT,
  ADD COLUMN IF NOT EXISTS agreed_terms BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE UNIQUE INDEX IF NOT EXISTS idx_rentals_idempotency_key
  ON public.rentals (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_rentals_receipt_number
  ON public.rentals (receipt_number)
  WHERE receipt_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_rentals_user_id ON public.rentals (user_id);
CREATE INDEX IF NOT EXISTS idx_rentals_owner_id ON public.rentals (owner_id);
CREATE INDEX IF NOT EXISTS idx_rentals_item_status
  ON public.rentals (item_id, order_status, scheduled_start_at, scheduled_end_at);

-- ----------------------------------------------------------------------------
-- 4. TABEL ktp_verifications (Penyimpanan Path Privat & Audit Keputusan)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ktp_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES public.rentals(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  user_email TEXT NOT NULL,
  user_name TEXT NOT NULL,
  item_id TEXT NOT NULL,
  item_name TEXT NOT NULL,
  ktp_storage_path TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
  attempt_number INTEGER NOT NULL DEFAULT 1,
  admin_note TEXT,
  reviewed_by UUID,
  reviewed_at TIMESTAMPTZ,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ktp_verifications_order_id ON public.ktp_verifications (order_id);
CREATE INDEX IF NOT EXISTS idx_ktp_verifications_user_id ON public.ktp_verifications (user_id);

-- ----------------------------------------------------------------------------
-- 5. TABEL user_reports, owner_reviews, item_discounts, user_push_tokens
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type TEXT NOT NULL CHECK (target_type IN ('item', 'order')),
  target_id TEXT NOT NULL,
  target_name TEXT NOT NULL,
  order_id UUID REFERENCES public.rentals(id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  description TEXT NOT NULL,
  reporter_id UUID,
  reporter_email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'resolved')),
  admin_action TEXT,
  reviewed_by UUID,
  reviewed_at TIMESTAMPTZ,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.owner_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID UNIQUE REFERENCES public.rentals(id) ON DELETE CASCADE,
  owner_id UUID,
  owner_email TEXT NOT NULL,
  item_id TEXT NOT NULL,
  item_name TEXT NOT NULL,
  reviewer_id UUID NOT NULL,
  reviewer_email TEXT NOT NULL,
  reviewer_name TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.item_discounts (
  item_id TEXT PRIMARY KEY,
  discount_percent INTEGER NOT NULL DEFAULT 0 CHECK (discount_percent BETWEEN 0 AND 80),
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_push_tokens (
  email TEXT PRIMARY KEY,
  user_id UUID,
  expo_push_token TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 6. FUNGSI TRANSAKSI ATOMIK (Anti Race Condition & Validasi Harga Server)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_rental_request_atomic(
  p_item_id TEXT,
  p_duration_days INTEGER,
  p_scheduled_start TIMESTAMPTZ,
  p_idempotency_key TEXT,
  p_agreed_terms BOOLEAN
)
RETURNS public.rentals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_user public.app_users%ROWTYPE;
  v_listing public.owner_listings%ROWTYPE;
  v_existing public.rentals%ROWTYPE;
  v_end_at TIMESTAMPTZ;
  v_unit_price NUMERIC(12, 0);
  v_total NUMERIC(12, 0);
  v_receipt TEXT;
  v_created public.rentals%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan untuk mengajukan sewa.';
  END IF;

  IF NOT p_agreed_terms THEN
    RAISE EXCEPTION 'Syarat peminjaman dan ketentuan denda wajib disetujui.';
  END IF;

  IF p_duration_days < 1 OR p_duration_days > 365 THEN
    RAISE EXCEPTION 'Durasi sewa harus antara 1 sampai 365 hari.';
  END IF;

  -- Idempotency check
  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.rentals
    WHERE idempotency_key = p_idempotency_key AND user_id = v_uid;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  SELECT * INTO v_user FROM public.app_users WHERE auth_id = v_uid;
  IF FOUND AND v_user.is_blocked THEN
    RAISE EXCEPTION 'Akun Anda sedang diblokir dan tidak dapat memulai transaksi baru.';
  END IF;

  -- Lock iklan agar pemeriksaan ketersediaan bersifat atomik
  SELECT * INTO v_listing
  FROM public.owner_listings
  WHERE id::TEXT = p_item_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Barang tidak ditemukan di database.';
  END IF;

  IF v_listing.owner_id = v_uid OR LOWER(v_listing.owner_email) = LOWER(COALESCE(v_user.email, '')) THEN
    RAISE EXCEPTION 'Anda tidak dapat menyewa barang milik Anda sendiri.';
  END IF;

  IF v_listing.status <> 'approved' OR v_listing.availability <> 'Aktif' THEN
    RAISE EXCEPTION 'Barang belum tayang atau sedang tidak tersedia.';
  END IF;

  v_end_at := p_scheduled_start + (p_duration_days || ' days')::INTERVAL;

  IF EXISTS (
    SELECT 1
    FROM public.rentals r
    WHERE r.item_id = p_item_id
      AND r.order_status IN ('awaiting_payment', 'ready_for_pickup', 'active', 'return_requested', 'disputed')
      AND r.scheduled_start_at < v_end_at
      AND p_scheduled_start < r.scheduled_end_at
  ) THEN
    RAISE EXCEPTION 'Jadwal bentrok dengan reservasi lain untuk unit ini.';
  END IF;

  IF v_listing.discount_percent > 0 THEN
    v_unit_price := GREATEST(1000, ROUND(v_listing.price_per_day * (100 - v_listing.discount_percent) / 100.0));
  ELSE
    v_unit_price := v_listing.price_per_day;
  END IF;
  v_total := v_unit_price * p_duration_days;
  v_receipt := 'SWK-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', '') FROM 1 FOR 6));

  INSERT INTO public.rentals (
    user_id, owner_id, owner_email, owner_name,
    renter_name, renter_email, item_id, name, image_seed, image_url,
    category_name, price_per_day, agreed_original_price, agreed_discount_percent,
    duration_days, total_price, receipt_number, idempotency_key,
    order_status, payment_status, scheduled_start_at, scheduled_end_at,
    due_at, agreed_terms, is_demo
  ) VALUES (
    v_uid, v_listing.owner_id, v_listing.owner_email, v_listing.owner_name,
    COALESCE(v_user.name, 'Penyewa'), COALESCE(v_user.email, ''),
    p_item_id, v_listing.name, p_item_id, v_listing.photo_url,
    v_listing.category_id, v_unit_price, v_listing.price_per_day, COALESCE(v_listing.discount_percent, 0),
    p_duration_days, v_total, v_receipt, p_idempotency_key,
    'pending_verification', 'unpaid', p_scheduled_start, v_end_at,
    v_end_at, TRUE, v_listing.is_demo
  )
  RETURNING * INTO v_created;

  RETURN v_created;
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_rental_order_atomic(p_order_id UUID)
RETURNS public.rentals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_order public.rentals%ROWTYPE;
  v_listing public.owner_listings%ROWTYPE;
  v_pay_ref TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.';
  END IF;

  SELECT * INTO v_order FROM public.rentals WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pesanan tidak ditemukan.';
  END IF;

  IF v_order.owner_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Hanya pemilik barang yang dapat menerima pesanan ini.';
  END IF;

  IF v_order.order_status <> 'pending_owner' THEN
    RAISE EXCEPTION 'Pesanan belum lolos verifikasi KTP atau sudah diproses.';
  END IF;

  SELECT * INTO v_listing FROM public.owner_listings WHERE id::TEXT = v_order.item_id FOR UPDATE;
  IF NOT FOUND OR v_listing.availability <> 'Aktif' THEN
    RAISE EXCEPTION 'Unit tidak tersedia untuk ditahan.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.rentals r
    WHERE r.id <> v_order.id
      AND r.item_id = v_order.item_id
      AND r.order_status IN ('awaiting_payment', 'ready_for_pickup', 'active', 'return_requested', 'disputed')
      AND r.scheduled_start_at < v_order.scheduled_end_at
      AND v_order.scheduled_start_at < r.scheduled_end_at
  ) THEN
    RAISE EXCEPTION 'Bentrok jadwal dengan reservasi aktif lain.';
  END IF;

  v_pay_ref := 'PAY-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', '') FROM 1 FOR 10));

  UPDATE public.rentals
  SET order_status = 'awaiting_payment',
      payment_reference = COALESCE(payment_reference, v_pay_ref),
      payment_expires_at = NOW() + INTERVAL '15 minutes',
      updated_at = NOW()
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  RETURN v_order;
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. KEBIJAKAN ROW LEVEL SECURITY (RLS) & STORAGE PRIVAT KTP
-- ----------------------------------------------------------------------------
ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owner_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rentals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ktp_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owner_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.item_discounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "app_users_read_self_or_admin" ON public.app_users;
CREATE POLICY "app_users_read_self_or_admin" ON public.app_users
  FOR SELECT USING (auth_id = auth.uid() OR public.is_sewakuy_admin());

DROP POLICY IF EXISTS "app_users_update_self_or_admin" ON public.app_users;
CREATE POLICY "app_users_update_self_or_admin" ON public.app_users
  FOR UPDATE USING (auth_id = auth.uid() OR public.is_sewakuy_admin());

DROP POLICY IF EXISTS "listings_public_read_approved_or_owner_admin" ON public.owner_listings;
CREATE POLICY "listings_public_read_approved_or_owner_admin" ON public.owner_listings
  FOR SELECT USING (
    status = 'approved'
    OR owner_id = auth.uid()
    OR public.is_sewakuy_admin()
  );

DROP POLICY IF EXISTS "listings_owner_insert" ON public.owner_listings;
CREATE POLICY "listings_owner_insert" ON public.owner_listings
  FOR INSERT WITH CHECK (owner_id = auth.uid() AND status = 'pending');

DROP POLICY IF EXISTS "listings_owner_or_admin_update" ON public.owner_listings;
CREATE POLICY "listings_owner_or_admin_update" ON public.owner_listings
  FOR UPDATE USING (owner_id = auth.uid() OR public.is_sewakuy_admin());

DROP POLICY IF EXISTS "rentals_read_parties_or_admin" ON public.rentals;
CREATE POLICY "rentals_read_parties_or_admin" ON public.rentals
  FOR SELECT USING (
    user_id = auth.uid()
    OR owner_id = auth.uid()
    OR public.is_sewakuy_admin()
  );

DROP POLICY IF EXISTS "ktp_read_submitter_or_admin_only" ON public.ktp_verifications;
CREATE POLICY "ktp_read_submitter_or_admin_only" ON public.ktp_verifications
  FOR SELECT USING (user_id = auth.uid() OR public.is_sewakuy_admin());

DROP POLICY IF EXISTS "ktp_insert_self_only" ON public.ktp_verifications;
CREATE POLICY "ktp_insert_self_only" ON public.ktp_verifications
  FOR INSERT WITH CHECK (user_id = auth.uid() AND status = 'pending');

DROP POLICY IF EXISTS "ktp_admin_review_only" ON public.ktp_verifications;
CREATE POLICY "ktp_admin_review_only" ON public.ktp_verifications
  FOR UPDATE USING (public.is_sewakuy_admin());

DROP POLICY IF EXISTS "reviews_public_read" ON public.owner_reviews;
CREATE POLICY "reviews_public_read" ON public.owner_reviews
  FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "reviews_completed_renter_insert" ON public.owner_reviews;
CREATE POLICY "reviews_completed_renter_insert" ON public.owner_reviews
  FOR INSERT WITH CHECK (
    reviewer_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.rentals r
      WHERE r.id = order_id
        AND r.user_id = auth.uid()
        AND r.order_status = 'completed'
        AND COALESCE(r.owner_id, gen_random_uuid()) <> auth.uid()
    )
  );

-- Bucket Storage Privat untuk Foto KTP (bukan publik)
INSERT INTO storage.buckets (id, name, public)
VALUES ('sewakuy-ktp', 'sewakuy-ktp', FALSE)
ON CONFLICT (id) DO UPDATE SET public = FALSE;

DROP POLICY IF EXISTS "ktp_storage_upload_self" ON storage.objects;
CREATE POLICY "ktp_storage_upload_self" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'sewakuy-ktp'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
  );

DROP POLICY IF EXISTS "ktp_storage_read_self_or_admin" ON storage.objects;
CREATE POLICY "ktp_storage_read_self_or_admin" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'sewakuy-ktp'
    AND (
      (storage.foldername(name))[1] = auth.uid()::TEXT
      OR public.is_sewakuy_admin()
    )
  );
