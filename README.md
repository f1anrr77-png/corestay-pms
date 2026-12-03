# Hotel PMS — Web App (Next.js + Postgres/Neon + Vercel)

Aplikasi Property Management System (PMS) hotel: login multi-role, reservasi,
housekeeping, billing/folio, dan **Night Audit Report** yang formatnya
mengikuti laporan operasional (Today Actual/Budget, Month To Date,
Variance vs Budget, Same Month Last Year, Variance vs Last Year).

## 1. Setup Database (Neon Postgres di Vercel) + Login + Storage logo

Aplikasi TIDAK lagi memakai Supabase. Semua cukup dari dashboard Vercel:

1. Buka project di Vercel → tab **Storage** → **Create Database** → pilih **Neon (Postgres)**.
   Variabel `DATABASE_URL` otomatis terisi.
2. Tab **Storage** → **Create** → **Blob** (opsional, untuk logo properti).
   Variabel `BLOB_READ_WRITE_TOKEN` otomatis terisi.
3. Tab **Settings → Environment Variables** → tambahkan `AUTH_SECRET`
   (teks acak panjang; buat dengan `openssl rand -base64 32`).
4. Siapkan tabel (sekali saja) dari komputer Anda:
   ```bash
   vercel env pull .env.local     # ambil DATABASE_URL dsb dari Vercel
   npm install
   npm run db:setup               # shim + schema.sql + semua migrasi, berurutan
   ```
   Skrip melaporkan setiap file; error "sudah ada" diabaikan, error lain ditampilkan di akhir.
5. Buat akun pertama: buka `/register` (otomatis jadi admin properti), atau lewat terminal:
   ```bash
   npm run user:create -- gm@hotel.com PasswordRahasia "Nama GM" gm
   ```
   Role: `owner`, `gm`, `admin` (full akses), `front_office`, `fnb`, `housekeeping`, `finance`. Setelah ada Owner, akun lain bisa dibuat di menu Manajemen Pengguna.

## 2. Jalankan di komputer lokal (opsional)

```bash
cp .env.example .env.local   # isi DATABASE_URL & AUTH_SECRET
npm install
npm run db:setup
npm run dev
```

## 3. Deploy ke Vercel

Push ke GitHub → import di Vercel → hubungkan Neon & Blob (langkah 1) → tambahkan `AUTH_SECRET` → Deploy.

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
  lib/db, lib/auth        → koneksi Postgres (Neon)   supabase/               → koneksi Supabase (client & server) login
  nightAuditReport.ts     → mesin perhitungan laporan
neon/database.sql         → skema database lengkap (jalankan: npm run db:setup)
```

## Catatan Keamanan (RLS)

Row Level Security sudah aktif: hanya user yang login (`authenticated`) yang
bisa mengakses data. Untuk kontrol lebih ketat per role (misal housekeeping
tidak bisa lihat billing), tambahkan kondisi `profiles.role` di policy pada
`neon/database.sql` sesuai kebutuhan operasional hotel Anda.
