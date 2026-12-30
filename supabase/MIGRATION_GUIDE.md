# Panduan Penerapan Migrasi Supabase (Lingkungan Uji)

Panduan langkah demi langkah bagi pemula untuk menerapkan skema baru di proyek Supabase **lingkungan uji** (jangan langsung dijalankan di database produksi sebelum seluruh pemeriksaan lolos).

---

## 1. Persiapan Sebelum Menjalankan Migrasi

1. Buka Dashboard Supabase proyek uji Anda (`https://supabase.com/dashboard`).
2. Masuk ke menu **SQL Editor**.
3. **Periksa data lama** terlebih dahulu (jalankan query baca saja ini agar tahu kondisi data yang sudah ada):

```sql
-- Cek apakah ada akun admin lama yang belum punya auth_id atau email ganda
SELECT id, auth_id, email, role, is_blocked, warning_count
FROM public.app_users
ORDER BY created_at DESC;

-- Cek listing yang belum memiliki owner_id (perlu dipetakan manual bila owner_email ada di app_users)
SELECT id, owner_id, owner_email, name, status
FROM public.owner_listings
WHERE owner_id IS NULL;

-- Cek pesanan lama di rentals
SELECT id, user_id, item_id, name, created_at
FROM public.rentals
ORDER BY created_at DESC
LIMIT 20;
```

> **Catatan keamanan data lama:** Jangan menebak `owner_id` dari nama barang atau nama pemilik. Pemetaan hanya aman dilakukan apabila `owner_email` cocok persis dengan `email` terverifikasi di `auth.users` / `app_users`. Data yang tidak cocok biarkan bertanda untuk ditinjau manual.

---

## 2. Urutan Penerapan Migrasi

1. Salin seluruh isi file `supabase/migrations/20261230_sewakuy_business_flow.sql` ke **SQL Editor** Supabase lalu klik **Run**.
2. Aktifkan trigger pendaftaran user baru pada `auth.users` (hanya bila belum ada):

```sql
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();
```

3. Petakan `owner_id` pada `owner_listings` yang sudah jelas kecocokan email terverifikasinya:

```sql
UPDATE public.owner_listings ol
SET owner_id = u.id
FROM auth.users u
WHERE ol.owner_id IS NULL
  AND LOWER(ol.owner_email) = LOWER(u.email)
  AND u.email_confirmed_at IS NOT NULL;
```

4. **Menetapkan Admin Sah (WAJIB lewat SQL / Server, bukan dari aplikasi):**
   Ganti `email-admin-sah@contoh.id` dengan email akun Admin resmi yang sudah terdaftar di Supabase Auth, lalu jalankan:

```sql
INSERT INTO public.app_users (auth_id, email, name, role)
SELECT id, LOWER(email), COALESCE(raw_user_meta_data->>'full_name', 'Admin Sewakuy'), 'admin'
FROM auth.users
WHERE LOWER(email) = LOWER('email-admin-sah@contoh.id')
ON CONFLICT (email) DO UPDATE
  SET auth_id = EXCLUDED.auth_id,
      role = 'admin';
```

5. Pastikan Storage bucket `sewakuy-ktp` sudah berstatus **Private** (`public = false`) di menu **Storage** Supabase.

---

## 3. Verifikasi Setelah Migrasi

Jalankan kueri pengecekan berikut untuk memastikan migrasi berjalan normal:

```sql
-- Pastikan admin sah memiliki role = 'admin' dan auth_id terisi
SELECT id, auth_id, email, role FROM public.app_users WHERE role = 'admin';

-- Pastikan bucket KTP bersifat privat
SELECT id, name, public FROM storage.buckets WHERE id = 'sewakuy-ktp';

-- Pastikan RLS aktif pada tabel penting
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('app_users', 'owner_listings', 'rentals', 'ktp_verifications', 'owner_reviews');
```

---

## 4. Pemulihan Jika Migrasi Gagal

Karena migrasi memakai `CREATE TABLE IF NOT EXISTS` dan `ADD COLUMN IF NOT EXISTS`, data lama tidak dihapus. Jika terjadi kendala di lingkungan uji:

1. Hapus sementara trigger yang baru dibuat bila menghalangi pendaftaran uji:
   ```sql
   DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
   DROP TRIGGER IF EXISTS trg_protect_app_users ON public.app_users;
   ```
2. Jika kebijakan RLS memblokir akses karena `auth_id` di `app_users` belum terisi, isi dulu `auth_id` dari `auth.users` sebelum mengaktifkan RLS kembali:
   ```sql
   UPDATE public.app_users a
   SET auth_id = u.id
   FROM auth.users u
   WHERE a.auth_id IS NULL AND LOWER(a.email) = LOWER(u.email);
   ```
3. Periksa log error di **Database → Logs** Supabase sebelum mencoba ulang.
