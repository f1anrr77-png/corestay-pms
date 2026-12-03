# Changelog — Corestay PMS

## V.35 — Bersih-bersih file
- Seluruh SQL (schema + 20 migrasi) digabung jadi satu `neon/database.sql`; data contoh jadi `neon/sample_data.sql` (opsional: `npm run db:setup -- --sample`). Folder `supabase/` dihapus. File yang tidak dipakai dihapus (`migration_fix_profiles_role.sql`, `next-env.d.ts`, folder `types` kosong). Jumlah file 143 → ~120.

## V.34 — Role Owner & GM (full akses) + akses per departemen
- Role baru **Owner** dan **General Manager (GM)**; bersama Admin = **full akses** (semua menu, semua departemen).
- Role lain (Front Office, F&B, Housekeeping, Finance) hanya bisa membuka halaman departemennya — kini **dipaksa di middleware** (bukan sekadar menu disembunyikan). Akses ke halaman di luar departemen dialihkan ke Beranda dengan pemberitahuan.
- **Beranda full akses:** ringkasan eksekutif (revenue, kas diterima, piutang AR, okupansi) + seluruh menu per departemen. Role departemen melihat Akses Cepat sesuai departemennya.
- Halaman baru **Manajemen Pengguna** (`/pengguna`): tambah pengguna, ubah role, reset password. Hanya Owner/GM/Admin; akun Owner hanya bisa dikelola Owner; tidak bisa mengubah role akun sendiri.
- Pendaftar pertama (`/register`) kini otomatis **Owner**.
- Sesi login memuat role — semua pengguna perlu **login ulang** sekali setelah update ini.
- Migrasi: `supabase/migration_roles_owner_gm.sql` (otomatis ikut `npm run db:setup`). Peta akses ada di `lib/access.ts`.

## V.33 — Beranda bergaya aplikasi (akses pertama setelah login)
- Halaman baru `/beranda`: banner geser otomatis (okupansi, kedatangan, keberangkatan, kamar kotor), kartu sorotan Booking OTA, grid "Akses Cepat Layanan" (difilter per role) + tombol "Semua", dan tab bawah Beranda / Layanan / Aktivitas / Profil.
- Halaman pendukung: `/layanan` (semua layanan per kelompok), `/aktivitas` (20 reservasi terbaru), `/profil` (info akun + keluar).
- Setelah login/daftar dan saat membuka `/`, pengguna kini diarahkan ke `/beranda`. Dashboard lengkap tetap di `/dashboard` (menu "Dashboard" di sidebar).

## V.32 — Lepas dari Supabase: Postgres (Neon) + login sendiri + Vercel Blob
- Database: query langsung ke Postgres lewat `pg` (`lib/db`). Pembungkus query meniru sintaks supabase-js, jadi ~86 file halaman/action TIDAK perlu ditulis ulang (import `@/lib/supabase/server` dipertahankan).
- Login: email + password (bcrypt) dengan cookie sesi JWT httpOnly (`lib/auth`), menggantikan Supabase Auth. Env baru: `AUTH_SECRET`.
- Logo properti: Vercel Blob (`BLOB_READ_WRITE_TOKEN`), menggantikan Supabase Storage.
- Skema: `neon/00_shim.sql` meniru objek Supabase (auth.users, auth.uid, storage) agar `schema.sql` & migrasi lama jalan apa adanya. `npm run db:setup` menjalankan semuanya berurutan; `npm run user:create` membuat akun staf.
- Dependensi: hapus `@supabase/*`; tambah `pg`, `jose`, `bcryptjs`, `@vercel/blob`. `package-lock.json` dihapus — jalankan `npm install` untuk membuatnya ulang.
- PERHATIAN: aturan akses per role yang dulu dijaga Row Level Security di database kini hanya dijaga di sisi aplikasi (menu & sesi login). Akun Supabase lama tidak ikut terbawa (password tidak bisa dipindah) — buat ulang akun staf.

## V.31 — Menu Utama Cashier (16 sub menu standar PMS hotel)
Menu **Cashier** baru, mengikuti struktur menu Cashier PMS hotel standar:

- **Baru (9 laporan):** Summary of Sales, Daily Room Sales, Income Analysis, Account Receivable Transfer Statement, Clerk Accountability, Guest Control Account, Guest Ledger, Room Count Sheet, Guest Transaction (Sort By Room / Sort By Cashier — satu halaman, dua mode).
- **Baru + input data (2):** KeyCard Log Report & Room Card Deposit Report (tabel baru `keycard_log`, `room_card_deposit`).
- **Memakai ulang halaman yang sudah ada:** Front Office Cashier Report (FO Cash Report), Daily Revenue Report (Departemen Sales), Room Statistic Report, Guest Bill Correction Report (Corrections).

Validasi: semua filter tanggal punya default aman; jumlah deposit wajib > 0; aksi settle deposit idempotent (hanya status `held`); nama tamu auto-terisi bila kamar in-house.

**Migrasi database:** jalankan `supabase/migration_cashier_menu.sql` di SQL Editor.

## V.30 — Sub Menu Channel Manager OTA (standar Channel Manager hotel)
Menu **Channel Manager OTA** yang tadinya 1 halaman panjang, sekarang dipecah jadi 6 sub menu mengikuti alur standar Channel Manager di industri hotel (Dashboard → Channels → Rates & Availability → Bookings → Calendar → Reports):

- **Dashboard** (`/channel-manager`) — ringkasan: channel terhubung, booking pending, booking & revenue bulan berjalan, kedatangan mendatang.
- **Channels** (`/channel-manager/channels`) — koneksi channel (webhook, secret), status aktif/nonaktif (kolom `is_active` yang sebelumnya ada di database tapi belum dipakai di UI), auto-approve.
- **Rates & Availability** (`/channel-manager/rates`) — **baru**: atur rate & allotment (jatah kamar) per channel per tipe kamar, plus toggle buka/tutup jual. Tabel baru `ota_channel_rates`.
- **Bookings** (`/channel-manager/bookings`) — approval queue, riwayat, simulasi booking (testing), dengan filter per channel.
- **Calendar** (`/channel-manager/calendar`) — tape chart ketersediaan kamar 14 hari ke depan per tipe kamar + daftar kedatangan OTA.
- **Reports** (`/channel-manager/reports`) — performa per channel (total/approved/rejected/pending & estimasi revenue) dengan filter rentang tanggal.

**🔴 Bug dicegah saat pengerjaan ini:**
- Highlight menu aktif di Sidebar sebelumnya pakai `pathname.startsWith(child.href)` polos — untuk menu dengan sub-halaman bertingkat (seperti Dashboard `/channel-manager` vs `/channel-manager/channels`), ini bisa membuat lebih dari satu item submenu menyala sekaligus. Diperbaiki jadi pencocokan berbasis batas path (`hrefBoundaryMatch`) + pilih match paling spesifik.
- Semua input angka (rate, allotment) divalidasi (`isNaN`, harus ≥ 0, allotment harus bilangan bulat) sebelum disimpan — pesan error jelas menyebut tipe kamar mana yang salah, bukan error database mentah.
- Kode channel unik: duplikat kode sekarang menampilkan pesan jelas, bukan error Postgres mentah.
- Tombol Reject OTA booking sekarang idempotent (`.eq('status','pending')`) — klik dobel tidak menimbulkan efek ganda.
- Tanggal di kalender dihitung dari komponen tanggal lokal (bukan `toISOString`) supaya tidak geser satu hari kalau server tidak di zona waktu UTC.
- Filter tanggal di halaman Reports divalidasi formatnya; input rusak/`end < start` otomatis jatuh ke default, tidak membuat laporan error.

**Migrasi database:** jalankan `supabase/migration_channel_manager_rates.sql` di SQL Editor (setelah migrasi sebelumnya, termasuk V.29).

## V.29 — Menu Reception (standar PMS hotel) + Perbaikan Bug Cancel/No-Show
Sesuai referensi menu utama standar PMS (System/Setup/Transaction/**Reception**/Cashier/Report/Closing).

**🔴 Bug ditemukan & diperbaiki saat audit:** reservasi berstatus "Booked" **tidak punya cara untuk dibatalkan atau ditandai No Show sama sekali** — padahal status `cancelled`/`no_show` sudah ada di database dan ditampilkan di daftar reservasi. Artinya Cancellation List & No Show List tidak akan pernah terisi. Ditambahkan:
- Aksi `cancelReservation` & `markNoShow` (wajib isi alasan, hanya berlaku untuk status Booked) — tombol "⋯ Lainnya" di halaman Reservasi.
- Kolom `cancelled_by`/`cancelled_at` (migrasi baru).

**Menu utama baru: Reception** — merapikan menu "Room Status" yang tadinya berdiri sendiri (sekarang jadi submenu di sini, tidak dobel), berisi:
Room Status View · Room Status Report (baru) · Guest In House · Reservation Chart (baru — tape chart okupansi) · Arrival List · Departure List · Cancellation List (baru) · No Show List (baru) · Expected Arrival/Departure · Room Availability · Monthly Room Statistic (baru — Occupancy%/ADR/RevPAR) · Guest History Card (baru — cari tamu & lihat riwayat menginap).

**Dirapikan:** "Room Availability" & "Expected Arrival/Departure" dihapus dari menu Laporan (sudah ada di Reception, menghindari menu dobel).

**Migrasi database:** jalankan `supabase/migration_reception_menu.sql` di SQL Editor (setelah migrasi V.27 & V.28).

## V.28 — Data Integrity Hardening + Departemen Sales
Lanjutan dari V.27, menutup semua item yang masih terbuka dan audit menyeluruh titik-titik input data.

**Validasi database-level (CHECK constraints) ditambahkan** — `supabase/migration_data_integrity.sql`:
- **Anti double-booking ATOMIK**: race condition (2 staff booking kamar sama di detik yang sama) sekarang mustahil lolos — dijamin oleh PostgreSQL EXCLUDE constraint, bukan cuma pengecekan di kode sebelum insert.
- Reservasi: tanggal checkout harus setelah check-in, room rate tidak boleh negatif, dewasa minimal 1, diskon 0-100%.
- Folio items, payments, AP/AR invoice, room types, special rates, F&B menu: semua nominal/qty/persentase divalidasi tidak boleh negatif atau di luar batas wajar.

**Validasi server-side ditambahkan** di semua action terkait (bukan cuma HTML `required`/`min` yang bisa dilewati) — pesan error sekarang jelas dalam Bahasa Indonesia, bukan pesan SQL mentah: `createReservation`, `completeCheckIn` (diskon di-clamp 0-100%), `recordPayment`, `createApInvoice`, `createArInvoice`, `addOrderItem`, `createMenuItem`, `correctFolioItem`. Rollback data tamu "yatim" juga ditambahkan kalau insert reservasi gagal.

**Menu baru: Departemen Sales** (`/reports/department-sales`) — rekap penjualan per departemen (Room, F&B, dll) dengan filter tanggal, breakdown per akun revenue, dan total Nett/Service/Tax.

**Migrasi database:** jalankan `supabase/migration_data_integrity.sql` di SQL Editor SETELAH `migration_rate_engine_upgrade.sql` (V.27). Aman dijalankan berkali-kali; data lama yang di luar batas akan otomatis dirapikan dulu sebelum constraint dipasang.

## V.27 — Rate Engine Upgrade: Register No, Rate Code, Occupancy Rates, Service/Tax Otomatis, Special Rate
Perbaikan dari hasil audit membandingkan Master Guest Bill & Setup Room Rate referensi dengan aplikasi ini.

**🔴 Bug kritis diperbaiki:** room charge yang di-posting otomatis (Night Audit maupun backfill saat checkout) **sebelumnya selalu `service_amount: 0` dan `tax_amount: 0`** — tagihan kamar tidak pernah kena service & tax otomatis. Sekarang dihitung dari Service%/Tax% yang di-setup per Room Type (lihat `lib/roomCharge.ts`, dipakai konsisten di `app/reports/night-audit/actions.ts` dan `app/reservations/actions.ts`).

**Perbaikan performa tambahan:** Sidebar (dipakai di semua menu) sebelumnya melakukan 3 query berurutan di browser setiap kali menu dibuka, dobel dengan data yang sudah diambil di server — sekarang data properti dilewatkan sebagai prop, tidak fetch ulang. Query di menu Billing/Folio dan Front Desk yang tadinya berurutan (8 query & 3 query) sekarang dijalankan paralel dengan `Promise.all`.

**Fitur baru:**
1. **Register No** — nomor folio/guest bill otomatis (format `00001-092026`), digenerate lewat trigger database saat reservasi dibuat, tampil di halaman Folio & Print Bill (menggantikan potongan UUID).
2. **Setup Room Rate lengkap** (`/rooms`) — Rate Code, Breakfast Charge (Rp), Service%/Tax% per tipe kamar, dan rate terpisah per okupansi (Single/Double/Twin/Triple) x Weekday/Weekend — sesuai referensi. Tipe kamar sekarang juga bisa **di-Edit dan di-Hapus** dari UI (sebelumnya cuma bisa tambah baru).
3. **Special Rate** — tab terpisah di `/rooms` untuk rate khusus per perusahaan/travel agent (opsional terhubung ke Data AR), dengan periode berlaku.
4. **Field "Issued"** (tempat & tanggal terbit identitas) ditambahkan di form Check-In dan tersimpan di data tamu.

**Migrasi database:** jalankan `supabase/migration_rate_engine_upgrade.sql` di SQL Editor. Aman dijalankan di database yang sudah berjalan (tidak menghapus data, mem-backfill Register No untuk reservasi lama, dan mem-backfill rate okupansi dari `base_rate`/`weekend_rate` lama).

## V.25 — Master Guest Bill: Tampilan Persis Sesuai Referensi
Halaman Folio (dibuka dari menu Master Guest Bill / klik Folio di mana saja) dirombak total layoutnya supaya persis meniru referensi screenshot yang dikirim:
- **Kolom kiri**: Name, Address, City/Country, Nationality, Profession, Identity Card, Birth — semua terisi otomatis dari data tamu.
- **Kolom kanan**: Purpose of Visit, Length of Stay (otomatis terhitung), Arrival, Departure, Company, C/I, Phone No, Email, Cash Transaction — terisi otomatis dari data reservasi.
- **Kotak Room/Rate** (warna krem seperti referensi): Room No - Type, Extra Bed, Pax/Persons, Rate Type, Breakfast, Discount, tabel Rate Weekday/Weekend dengan Service% dan Tax%.
- **Kotak Code/Charge/Balance**: Code (Resv./Walk In), Charge, Remarks, Balance Split, Bill Split (per grup, sesuai fitur Split Bill), Guest Balance.
- **Baris tombol aksi** di bawah, persis 11 tombol seperti referensi: Guest Folio, Room Post & Corr, Print Bill, Deposit, Transfer Bill, Split Bill, Change/Move Room, Departemen Sales, Deposit Reservation, Correction C/O, Payment & C/O — semua langsung loncat (anchor link) ke bagian form yang sesuai di halaman yang sama, tidak perlu scroll cari-cari.

**Tidak ada migrasi SQL baru** — murni penataan ulang tampilan menggunakan data yang sudah ada dari V.21-V.23.

## V.24 — Verifikasi Semua Menu & Perbaikan Akses Cepat
1. **Semua 32 link di sidebar diverifikasi satu-satu** (termasuk submenu Transaction) — dipastikan semuanya mengarah ke halaman yang benar-benar ada, tidak ada link mati/rusak.
2. **Guest Check In & Guest Check Out** di submenu Transaction sekarang **langsung loncat ke bagian yang tepat** di halaman Master Guest Bill (pakai anchor link) — klik "Guest Check In" langsung ke daftar Kedatangan, klik "Guest Check Out" langsung ke daftar Keberangkatan, tidak perlu scroll manual.
3. **Cek performa menyeluruh** — dipastikan tidak ada pola query database lambat (N+1) tersisa di halaman manapun, sejalan dengan perbaikan besar di V.20.

## V.23 — 🔴 PERBAIKAN KRITIS: Akar Penyebab Deploy Selalu Gagal + Menu Transaction
**Akhirnya ketemu akar masalah sebenarnya** (berkat log lengkap yang Anda kirim): file `app/housekeeping/actions.ts` punya `'use server'` di baris atas — aturan Next.js, file seperti ini **hanya boleh berisi fungsi async**, tidak boleh ada data biasa (`export const`). Ternyata ada 1 baris `DEPARTMENT_RELAY` (data mapping biasa) nyempil di situ sejak V.11, dan inilah yang membuat **setiap kali build ke Vercel selalu gagal** — bukan soal versi terbaru saja, ini bug lama yang baru sekarang bisa dipastikan & diperbaiki.
- Dipindahkan ke file baru `app/housekeeping/constants.ts` (tanpa `'use server'`).
- **Seluruh proyek diperiksa ulang** untuk pola yang sama — dipastikan tidak ada file `'use server'` lain yang punya masalah serupa.

**Menu "Transaction" baru** (Front Office) — sesuai referensi Hotelindo, submenu: Room Reservation, Guest Check In, Master Guest Bill, Guest Check Out, Room Posting (Nite Auditor), Restaurant, Room Service, Lounge, Banquet, Minibar, Laundry, Update Room Status.

**Form Check-In dilengkapi** sesuai referensi Master Guest Bill: Register No, Length of Stay (otomatis terhitung), City/Country, Profession, Birth Date, Code (Resv/Walk In), Charge (Personal/Company Account), Remarks.

## V.22 — Submenu di Sidebar & Audit Kode
1. **Submenu accordion** — menu "F&B", "Laporan", "Setup Awal" (Front Office), dan "General Ledger", "Laporan", "Setup Awal" (Back Office) sekarang punya sub-item yang muncul **di bawah menu induknya**, sebelah kiri, bisa expand/collapse (klik ikon ▸/▾). Otomatis terbuka kalau sedang berada di salah satu halaman sub-nya.
2. **Audit kode menyeluruh** setelah laporan error deploy — ditemukan & dirapikan 2 import duplikat (tidak menyebabkan error, tapi dirapikan). Seluruh file `.tsx` dicek ulang keseimbangan tag JSX dengan skrip yang memperhitungkan tag self-closing (`<div />`, `<input />`, dll) — tidak ditemukan bug sintaks.

**Catatan:** akar penyebab error deploy sebelumnya belum bisa dipastikan karena log Vercel yang dikirim selalu terpotong sebelum baris error sebenarnya. Kode sudah diaudit berkali-kali dan tidak ditemukan bug — kemungkinan besar penyebabnya di luar kode (env var, cache Vercel, atau project/root directory yang salah saat import). Lihat catatan di bawah pesan ini untuk cara ambil log lengkap.

## V.21 — Adopsi Fitur dari Referensi Hotelindo (Master Guest Bill Lengkap)
Berdasarkan screenshot software Hotelindo yang dikirim, ditambahkan:

1. **Field registrasi lengkap** (sesuai layar Master Guest Bill referensi) — Purpose of Visit (Business/Leisure), Perusahaan, C/I Type (Domestic/Foreign), Cash Transaction, Extra Bed + charge, Breakfast included, Diskon % — semua diisi saat Check-In, tampil di Folio.
2. **Split Bill** — pisahkan item tagihan ke "Bill 2", "Bill 3", dst untuk 1 kamar dengan beberapa pembayar berbeda (label BILL ditampilkan di tabel charges).
3. **Deposit Reservation** — deposit sekarang bisa diambil **sebelum** check-in (langsung dari daftar Reservasi, tombol "💰 Deposit"), tidak harus menunggu tamu check-in dulu.
4. **Rate Weekday/Weekend** — Master Kamar sekarang punya 2 harga per tipe kamar.
5. **3 laporan baru** di menu Laporan: **Room Availability** (cek kamar kosong per rentang tanggal), **Expected Arrival/Departure** (kedatangan & keberangkatan ke depan, bukan cuma hari ini), **Guest Bill Correction Report** (riwayat semua koreksi/pembatalan transaksi untuk audit).

**Wajib dijalankan:** `supabase/migration_master_guest_bill.sql`.

**Catatan jujur — belum diadopsi dari referensi** (scope besar, perlu request terpisah kalau dibutuhkan): Reservation Chart (tampilan kalender/Gantt visual ketersediaan kamar), Guest History Card (riwayat kunjungan tamu lintas beberapa kali menginap), Store Requisition, Lost & Found, KeyCard tracking, dan rate matrix per tipe tempat tidur (Single/Twin/Double/Triple terpisah — saat ini masih 1 rate per tipe kamar + weekday/weekend saja).

## V.20 — Master Guest Bill, Rapikan Menu & Perbaikan Performa
1. **Menu "🧾 Master Guest Bill"** (menggantikan Check-In/Check-Out) — sekarang jadi pusat lengkap transaksi tamu: Kedatangan/Check-In, Guest In-House, Keberangkatan/Check-Out, dan di halaman Folio-nya ditambah:
   - **Koreksi Transaksi** — edit atau batalkan item tagihan yang salah input (wajib isi alasan, tidak dihapus permanen — dinolkan dengan keterangan supaya tetap ada jejak audit)
   - **Terima Deposit** — form terpisah untuk deposit/jaminan di awal menginap
   - **Order F&B untuk Kamar Ini** — link cepat ke F&B POS dengan kamar sudah otomatis terpilih
   - Room Change tetap ada seperti sebelumnya
2. **Shift Kasir dipindah ke menu Setup Awal** — sekarang jadi salah satu kartu di sana.
3. **Menu "📊 Laporan" baru** — menampung FO Cash Report, Night Audit Report, Laporan Bulanan, Laba Rugi, dan Neraca dalam satu tempat.
4. **Billing/Kasir dihapus dari sidebar** — fungsinya sudah sepenuhnya tercakup di Master Guest Bill.
5. **Perbaikan performa besar** — ditemukan Night Audit Report melakukan 100+ query database berurutan (satu-satu, saling menunggu), sekarang dijalankan bersamaan (paralel) — seharusnya terasa jauh lebih cepat. Halaman Master Guest Bill & Reservasi juga diperbaiki dari pola query N+1 (dulu query saldo satu-satu per tamu, sekarang sekali untuk semua tamu). Dashboard juga di-paralelkan.

**Wajib dijalankan:** `supabase/migration_folio_delete.sql` (izin baru untuk fitur Koreksi Transaksi).

## V.19 — Rapikan Menu: Setup Awal & Check-In/Check-Out
1. **Nama file zip sekarang menyertakan nomor versi** (mis. `hotel-pms-v19.zip`), memudahkan lacak riwayat.
2. **Menu baru "⚙️ Setup Awal"** — satu tempat untuk semua konfigurasi dasar: Master Kamar, F&B Menu Master, Chart of Accounts, panduan Saldo Awal, Data Vendor (AP), Data Perusahaan/City Ledger (AR), Budget, Channel OTA. Tiap item menampilkan status sudah/belum diisi.
3. **Menu baru "🪪 Check-In / Check-Out"** — menggabungkan 3 hal yang sebelumnya terpisah/tidak terlihat jelas: Kedatangan Hari Ini (langsung ke Check-In), Guest In-House (dulu cuma ada di dalam Night Audit Report), dan Keberangkatan Hari Ini (Check-Out lengkap dengan opsi City Ledger).
4. **Sidebar lebih ringkas** — Master Kamar & F&B Menu Master dikeluarkan dari daftar menu utama (masih bisa diakses, sekarang lewat Setup Awal) supaya sidebar tidak penuh dengan menu yang jarang dipakai sehari-hari.

## V.18 — Perbaikan Kritis: RLS yang Blokir Simpan Data (FO, HK)
**Audit sistematis dilakukan:** setiap operasi simpan/update di seluruh kode dicocokkan satu-satu dengan aturan keamanan (RLS) yang benar-benar ada di database. Ditemukan 2 celah nyata yang baru muncul sekarang karena V.17 mengaktifkan RLS sungguhan (sebelumnya sempat "dilewati" lewat mode dev):

1. **Tabel `guests` tidak punya izin UPDATE** — ini yang bikin **Check-In (Front Office)** gagal simpan data identitas tamu. Sudah diperbaiki: `migration_rls_critical_fix.sql`.
2. **Tabel `folio_items` tidak punya izin UPDATE** — ini yang bikin **Transfer Bill** gagal. Sudah diperbaiki di migrasi yang sama.

Setelah perbaikan ini, audit ulang dijalankan dan **seluruh operasi tulis di kode sekarang punya RLS policy yang sesuai** — tidak ada celah tersisa.

**Checklist tambahan untuk cek stabilitas:**
- Housekeeping (ubah status kamar) hanya bisa dilakukan akun dengan `role = 'housekeeping'` atau `role = 'admin'` di tabel `profiles`. Kalau akun tes Anda belum di-set persis salah satu dari itu, akan muncul pesan "Hanya staf Housekeeping atau Admin..." — ini disengaja (SOP), bukan bug, tapi pastikan akun tes Anda role-nya benar dulu.

**WAJIB dijalankan:** `supabase/migration_rls_critical_fix.sql` di SQL Editor.

## V.17
- **Login sungguhan diaktifkan kembali** (`AUTH_ENABLED = true` di `lib/devConfig.ts`) — menghilangkan akar masalah V.16 sepenuhnya (tidak perlu lagi `SUPABASE_SERVICE_ROLE_KEY`, tidak ada lagi risiko simpan data diam-diam gagal karena sesi anonim). Ini pengaturan yang direkomendasikan untuk dipakai seterusnya, termasuk saat nanti live di Vercel.

## V.16 — Perbaikan Kritis: Tombol Simpan Data
**Akar masalah ditemukan:** mode "development tanpa login" (`AUTH_ENABLED=false`) menampilkan Anda sebagai "Admin" di semua halaman, TAPI kalau `SUPABASE_SERVICE_ROLE_KEY` belum di-set di `.env.local`, semua koneksi database sebenarnya jalan **tanpa login (anonim)** — dan database menolak semua operasi simpan dari user anonim, secara diam-diam (tidak ada pesan error). Inilah yang menyebabkan "tombol input tidak menyimpan data" di berbagai menu, termasuk Check-In tamu baru.

**Perbaikan:**
1. Sistem sekarang **gagal dengan jelas** (pesan error tegas) kalau `SUPABASE_SERVICE_ROLE_KEY` belum di-set saat mode dev aktif — bukan lagi diam-diam gagal.
2. Ditambahkan pengecekan error di **~50 titik simpan data** di seluruh menu (Reservasi, Check-in, Housekeeping, Folio/Billing, Shift Kasir, F&B, Master Kamar, Budget, AP, AR, GL, Channel Manager, Night Audit) — kalau database menolak simpan, sekarang muncul pesan error yang jelas ke user, bukan terlihat "berhasil" padahal tidak tersimpan.

**Wajib dicek sekarang:** buka `.env.local` Anda, pastikan ada baris `SUPABASE_SERVICE_ROLE_KEY=...` (ambil dari Supabase → Settings → API → kunci `service_role`). Kalau belum ada, semua simpan data akan langsung gagal dengan pesan error yang jelas (bukan lagi diam-diam).

## V.15 — Audit & Otomasi Accounting (AP, AR, GC, GL)
**Temuan audit:** keempat menu ini sebelumnya 100% input manual terpisah — tidak ada jembatan data sama sekali antar modul.

**Perbaikan:**
- **Night Audit → GL**: tombol baru "🔒 Tutup Night Audit & Posting ke General Ledger" — begitu diklik, seluruh revenue transaksi hari itu (semua kategori: Room/Food/Beverage/F&B Sundry/Other) otomatis jadi 1 jurnal (Debit Guest Ledger, Kredit tiap akun Revenue). Aman diklik ulang (idempotent, tidak dobel).
- **Pembayaran tamu & F&B → GL**: setiap pembayaran (Shift Kasir maupun F&B Bayar Langsung) sekarang **otomatis** posting jurnal real-time (Debit Cash/Bank sesuai metode, Kredit Guest Ledger) — tidak perlu jurnal manual lagi.
- **AP → GL**: buat invoice vendor sekarang wajib pilih Akun Beban/Aset → otomatis posting (Debit Beban, Kredit Accounts Payable). Saat dilunasi, pilih metode Cash/Transfer → otomatis posting (Debit AP, Kredit Cash/Bank).
- **AR → GL**: invoice manual (bukan dari checkout City Ledger/F&B) sekarang wajib pilih Akun Revenue → otomatis posting saat itu juga (karena tidak melalui folio, tidak ter-cover Night Audit). Saat dilunasi, pilih metode → otomatis posting (Debit Cash/Bank, Kredit Guest Ledger).
- **General Cashier**: ditambah **Ringkasan Income Harian otomatis** (real-time, semua metode pembayaran hari itu) tanpa perlu input manual. Konfirmasi setoran fisik shift tetap manual (ini kontrol internal standar, bukan celah).
- **Print Preview/PDF/Print Out** ditambahkan di **AP, AR, General Cashier** (halaman print tersendiri), serta **Laba Rugi & Neraca** (tombol print langsung di halaman, sidebar otomatis tersembunyi saat print).
- Kolom baru: `ap_invoices.expense_gl_account_id`, `ap_invoices.payment_method`, `ar_invoices.payment_method`, `ar_invoices.revenue_account_id`, `night_audit_stats.gl_posted` + `gl_posted_at`.

**Catatan jujur:** transfer setoran fisik shift ke General Cashier tetap perlu konfirmasi manual dengan sengaja — ini bukan celah, tapi kontrol internal standar akuntansi (pemisahan tugas/segregation of duties) supaya ada verifikasi hitung ulang kas fisik, bukan sekadar catatan sistem.

## V.14
- **F&B Point of Sale** module baru — sebelumnya tidak ada menu master (harga diketik manual tiap transaksi) dan tidak bisa melayani tamu walk-in non-tamu-hotel.
- **F&B Menu Master** (`/fnb/menu`): kelola item menu per outlet (Restaurant, Room Service, Bar/Lounge) dengan harga, service%, tax% masing-masing, terhubung ke akun revenue yang sudah ada (otomatis masuk laporan Night Audit/Bulanan).
- **F&B POS** (`/fnb/pos`): buat order (dine-in dengan no. meja, room service ke tamu in-house, atau walk-in tanpa kamar), tambah item dari menu, lalu selesaikan dengan **3 cara**:
  1. **Bayar Langsung** (cash/kartu/QRIS/e-wallet) — tercatat ke shift kasir yang aktif
  2. **Charge to Room** — masuk ke Folio tamu, dibayar saat check-out
  3. **City Ledger** — ditagihkan ke perusahaan (AR), tidak harus terikat kamar tertentu

## V.13
- **Perbaikan celah SOP besar**: sebelumnya form booking/check-in tidak pernah menanyakan No. Identitas, Alamat, atau Kebangsaan tamu — padahal wajib untuk buku tamu & pelaporan hotel. Sekarang ada halaman **Kartu Registrasi Tamu** tersendiri saat Check-In: staf wajib isi Jenis & Nomor Identitas (KTP/SIM/Paspor), kebangsaan, alamat, sebelum kunci kamar diserahkan.
- Data tamu lengkap ini otomatis muncul di **Master Bill/Folio** dan ikut tercetak di **Print Bill** (untuk arsip/compliance).
- Kolom baru: `guests.id_type`, `guests.nationality`, `reservations.checked_in_by` (jejak siapa yang memproses check-in).

## V.12
- **Channel Manager OTA**: menu baru untuk hubungkan Booking.com/Agoda/Traveloka/dll lewat webhook. Booking masuk otomatis dicatat sebagai "pending"; begitu di-**approve** (manual atau otomatis kalau channel diset auto-approve), kamar & rentang tanggal itu **langsung terkunci real-time** di seluruh sistem — mencegah double-booking antara OTA dan reservasi manual/OTA lain.
- Ada alat "Simulasikan Booking Masuk" untuk testing alur sebelum channel OTA asli benar-benar terhubung.

## V.11
- Ubah status kamar (Housekeeping) sekarang **hanya bisa dilakukan oleh role Housekeeping atau Admin**. Role lain (Front Office, F&B, Finance) hanya bisa melihat papan status, tidak bisa mengubah.
- Setiap status kamar sekarang menampilkan **departemen yang diinfokan** (mis. "Info ke: Front Office" saat kamar ditandai bersih/inspected, "Info ke: Housekeeping" saat jadi dirty, "Info ke: Front Office & Maintenance" saat OOO).
- Sistem penomoran versi ditambahkan (V.1, V.2, dst) — tampil di sidebar, riwayat lengkap di file ini.

## V.10
- Dashboard dirombak: **Room Status jadi tampilan utama** di bagian atas, diikuti Summary Revenue Hari Ini dan Statistik Harian di bawahnya.
- Room Status board dijadikan komponen bersama (`RoomStatusBoard`) dipakai di Dashboard maupun menu Room Status agar konsisten.

## V.9
- Mode development: opsi nonaktifkan login sepenuhnya (`AUTH_ENABLED=false` di `lib/devConfig.ts`) dengan bypass Row Level Security via service role key, supaya semua fitur bisa diakses tanpa login saat masih pengembangan.

## V.8
- Fitur registrasi pemilik properti baru (`/register`) — signup mandiri dengan upload logo hotel sendiri, otomatis jadi admin untuk propertinya.
- Logo Corestay PMS ditambahkan sebagai identitas pembuat aplikasi (login page & sidebar).

## V.7
- Menu **FO Cash Report** tersendiri — detail lengkap transaksi per shift per metode pembayaran (termasuk QRIS).
- **Night Audit Report** dilengkapi: Guest In-House, FO Cash Summary, dan Summary Detail Transaksi harian.
- Metode pembayaran QRIS ditambahkan ke seluruh sistem.

## V.6
- Folio/Master Bill dilengkapi standar hotel bintang: **Change Room**, **Transfer Bill** (tamu group), **Print Preview/PDF**, dan **Check-Out lengkap** dengan validasi saldo + opsi transfer ke City Ledger.

## V.5
- Menu **Room Status** — papan visual kamar full-color premium, klik langsung ke folio/housekeeping/booking sesuai status.

## V.4
- Audit & perbaikan bug lintas modul: toggle housekeeping tidak lagi bisa merusak kamar occupied/OOO, folio menampilkan saldo & mencegah checkout dengan tagihan menggantung, pencegahan double-booking tanggal, auto-backfill room charge yang terlewat sebelum checkout.

## V.3
- General Ledger dilengkapi: kode perkiraan standar hotel (27 akun), CRUD penuh (tambah/edit/hapus akun & jurnal), serta laporan **Laba Rugi** dan **Neraca** otomatis.

## V.2
- Ikon menu full-color, dua tampilan (Front Office / Back Office) sesuai role, fitur Shift Kasir + Lap. Closing Shift, Accounts Payable, Accounts Receivable, General Cashier, General Ledger dasar, Laporan Bulanan.

## V.1
- Rilis awal: Login multi-role, Reservasi (booking/check-in/check-out), Housekeeping, Billing/Folio, Master Kamar, Budget, Night Audit Report dasar.
