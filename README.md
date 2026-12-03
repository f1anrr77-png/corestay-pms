# Hotel PMS — Web App (Next.js + Supabase + Vercel)

Aplikasi Property Management System (PMS) hotel: login multi-role, reservasi,
housekeeping, billing/folio, dan **Night Audit Report** yang formatnya
mengikuti laporan operasional (Today Actual/Budget, Month To Date,
Variance vs Budget, Same Month Last Year, Variance vs Last Year).

## 1. Setup Supabase (database + auth) — GRATIS

1. Buat akun di https://supabase.com → **New Project**.
2. Buka **SQL Editor** → tempel seluruh isi file `supabase/schema.sql` → **Run**.
   Ini akan membuat semua tabel, relasi, Row Level Security, dan data awal
   (daftar akun revenue: Breakfast, Banquet, Room Service, Laundry, Spa, dll —
   sama seperti kolom di laporan Anda).
2b. **Kalau database Anda sudah pernah dipakai sebelumnya** (bukan project baru):
   buka SQL Editor lagi → tempel seluruh isi `supabase/migration_ALL_IN_ONE.sql`
   → **Run**. Cukup sekali — file ini sudah menggabungkan SEMUA migrasi yang
   pernah dibuat, aman dijalankan ulang kapan saja kalau ragu sudah jalan atau
   belum. **Anda tidak perlu lagi membuka file `migration_*.sql` lainnya satu
   per satu** — anggap semuanya arsip riwayat, cukup lihat `migration_ALL_IN_ONE.sql`.
3. Buka **Authentication → Users → Add User** untuk membuat akun staff pertama
   (misalnya admin). Setelah user dibuat, buka **Table Editor → profiles**,
   cari baris dengan email tsb, lalu ubah kolom `role` menjadi `admin`.
   (Role yang tersedia: `admin`, `front_office`, `fnb`, `housekeeping`, `finance`)
4. Buka **Project Settings → API** → salin:
   - `Project URL` → jadi `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public key` → jadi `NEXT_PUBLIC_SUPABASE_ANON_KEY`

## 2. Jalankan di komputer lokal (opsional, untuk uji coba dulu)

```bash
cp .env.example .env.local
# isi .env.local dengan URL & anon key dari Supabase
npm install
npm run dev
```

Buka http://localhost:3000 → login dengan akun admin yang dibuat tadi.

## 3. Deploy ke Vercel

**Opsi A — via GitHub (disarankan):**
1. Push folder project ini ke repo GitHub baru.
2. Buka https://vercel.com → **Add New Project** → import repo tersebut.
3. Saat diminta Environment Variables, isi:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
4. Klik **Deploy**. Selesai — aplikasi langsung live di `namaproyek.vercel.app`.

**Opsi B — via Vercel CLI:**
```bash
npm i -g vercel
vercel login
vercel
# ikuti instruksi, lalu tambahkan env var:
vercel env add NEXT_PUBLIC_SUPABASE_URL
vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY
vercel --prod
```

## 4. Alur Penggunaan Harian

1. **Master Kamar** (admin) — input tipe kamar & nomor kamar sekali di awal.
2. **Reservasi** — Front Office membuat booking baru, lalu Check-in saat tamu tiba.
3. **Housekeeping** — status kamar (clean/dirty/inspected) diupdate real-time.
4. **Billing/Folio** — semua departemen (F&B, Laundry, Spa, dll) posting
   charge ke folio tamu yang sedang in-house.
5. **Budget** (admin/finance) — set target bulanan sekali per bulan; sistem
   otomatis membaginya rata untuk kolom "Today Budget" & "MTD Budget".
6. **Night Audit Report** — setiap malam:
   - Klik **"Posting Room Revenue Otomatis"** agar revenue kamar tamu in-house
     tercatat ke laporan.
   - Isi/konfirmasi **Statistik Harian** (rooms occupied, complimentary, dst).
   - Laporan lengkap otomatis tampil dengan perbandingan vs Budget dan vs
     periode yang sama tahun lalu (data tahun lalu terisi otomatis begitu
     sistem sudah berjalan lebih dari 1 tahun).

## Struktur Proyek

```
app/
  login/                  → halaman login
  dashboard/              → ringkasan operasional
  reservations/           → booking, check-in, check-out
  housekeeping/           → status kamar
  billing/                → folio & posting charge
  rooms/                  → master tipe kamar & kamar (admin)
  budget/                 → target budget bulanan (admin/finance)
  reports/night-audit/    → laporan Night Audit
lib/
  supabase/               → koneksi Supabase (client & server)
  nightAuditReport.ts     → mesin perhitungan laporan
supabase/schema.sql       → skema database lengkap + RLS
```

## Catatan Keamanan (RLS)

Row Level Security sudah aktif: hanya user yang login (`authenticated`) yang
bisa mengakses data. Untuk kontrol lebih ketat per role (misal housekeeping
tidak bisa lihat billing), tambahkan kondisi `profiles.role` di policy pada
`supabase/schema.sql` sesuai kebutuhan operasional hotel Anda.

## V34 Production Hardening

For an existing Supabase database:
1. For a new Supabase project, run `supabase/schema_v34.sql` once.
2. For an existing project, run `supabase/migration_ALL_IN_ONE.sql` then `supabase/migration_v34_production_hardening.sql` (the V34 section is also appended to ALL_IN_ONE).
4. Verify `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel.
5. Keep `AUTH_ENABLED = true` for production.
6. Never put `SUPABASE_SERVICE_ROLE_KEY` in a production client bundle or browser environment.

V34 hardens atomic room transitions, property isolation, GL idempotency/balance, shift uniqueness, business dates, and the middleware missing-env failure path.
