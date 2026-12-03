# HOTEL PMS V35 FINAL — DEPLOYMENT CHECKLIST

## 1. Supabase — satu kali

1. Backup database Supabase terlebih dahulu.
2. Buka **SQL Editor**.
3. Buka `supabase/migration_FINAL_ONE_SHOT.sql`.
4. Copy seluruh isi file.
5. Paste ke satu query baru.
6. Klik **Run sekali**.
7. Hasil paling bawah harus:

`HOTEL PMS V35 FINAL DATABASE SETUP: PASS`

Jangan menjalankan `schema.sql`, `migration_ALL_IN_ONE.sql`, atau `migration_v35_production_hardening.sql` secara terpisah setelah file FINAL ini berhasil.

## 2. Vercel Environment Variables

Production wajib memiliki:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` hanya bila `AUTH_ENABLED=false`; pada production final `AUTH_ENABLED=true`, jadi service role tidak dipakai oleh request user.

Set variable untuk environment **Production**, lalu lakukan redeploy.

## 3. Deploy source

Upload/push isi project ini ke Vercel. Jangan meng-upload `.env.local` atau secret.

## 4. Smoke test setelah deploy

Urutan pengujian:

1. `/login`
2. Register property/user
3. Login
4. Room Type
5. Room
6. Guest + Reservation
7. Check-in
8. Folio / room charge
9. F&B order → direct payment
10. F&B order → charge room
11. F&B order → City Ledger
12. Payment
13. Check-out
14. GL manual journal
15. GL reversal
16. Night Audit
17. AP/AR
18. OTA webhook

Jika satu langkah gagal, catat pesan error persisnya; jangan menjalankan migration lain secara acak.

## Catatan V35.1

- Database BARU: cukup jalankan `migration_FINAL_ONE_SHOT.sql` (sudah termasuk patch keamanan).
- Database yang sudah terlanjur dijalankan: jalankan `migration_v35_1_security_patch.sql` sekali (aman diulang).
- Supabase -> Authentication -> Providers -> Email: matikan **"Allow new users to sign up"** setelah akun staf dibuat, kecuali memang ingin pendaftaran publik (halaman `/register`).
- Jangan commit `.env.local`. Pastikan `lib/devConfig.ts` -> `AUTH_ENABLED = true`.
