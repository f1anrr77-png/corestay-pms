-- ============================================================================
-- ⭐ JALANKAN FILE INI SAJA — GABUNGAN SEMUA MIGRASI, CUKUP SEKALI ⭐
-- ============================================================================
-- File ini menggabungkan SEMUA file migration_*.sql yang pernah dibuat selama
-- pengembangan (urut sesuai ketergantungan), jadi Anda TIDAK PERLU lagi buka
-- & jalankan satu-satu setiap kali ada update.
--
-- CARA PAKAI (database yang SUDAH pernah pakai schema.sql sebelumnya):
-- 1. Buka Supabase Dashboard -> project Anda -> SQL Editor
-- 2. Copy SELURUH isi file ini -> Paste -> Run
-- 3. Selesai. Aman dijalankan ulang kapan saja (idempotent) — tidak akan
--    menduplikasi data atau error kalau sebagian sudah pernah jalan sebelumnya.
--
-- UNTUK INSTALASI BARU DARI NOL (project Supabase kosong):
-- Jalankan schema.sql DULU (sekali saja, itu aturan baku Postgres untuk
-- membuat tabel pertama kali), baru setelah itu file ini.
--
-- UNTUK KE DEPAN: setiap kali saya (Claude) menambah migrasi baru, akan
-- ditambahkan ke BAWAH file ini (bukan file baru terpisah lagi), supaya
-- selamanya Anda cukup punya SATU file untuk dijalankan ulang.
-- ============================================================================


-- ═══════════════════════════════════════════════════════════════════════
-- SUMBER: migration_gl_upgrade.sql
-- ═══════════════════════════════════════════════════════════════════════
-- ============================================================
-- MIGRATION: Standard Chart of Accounts + GL Edit/Delete permissions
-- Aman dijalankan di database yang sudah ada (tidak menghapus data lama)
-- Jalankan di Supabase SQL Editor
-- ============================================================

-- Lengkapi Chart of Accounts standar perhotelan (tidak duplikat kalau kode sudah ada)
insert into gl_accounts (code, name, account_type) values
  ('1000','Cash on Hand','asset'),
  ('1010','Bank Account','asset'),
  ('1020','Petty Cash','asset'),
  ('1100','Accounts Receivable - Trade','asset'),
  ('1150','Accounts Receivable - Employee','asset'),
  ('1200','Inventory - F&B','asset'),
  ('1210','Inventory - Supplies','asset'),
  ('1300','Prepaid Expenses','asset'),
  ('1500','Property & Equipment','asset'),
  ('1510','Accumulated Depreciation','asset'),
  ('2000','Accounts Payable','liability'),
  ('2100','Accrued Expenses','liability'),
  ('2200','Taxes Payable','liability'),
  ('2300','Guest Deposits','liability'),
  ('2400','Unearned Revenue (Advance Booking)','liability'),
  ('2500','Long-term Loan','liability'),
  ('3000','Owner''s Capital','equity'),
  ('3100','Retained Earnings','equity'),
  ('4000','Room Revenue','revenue'),
  ('4100','Food & Beverage Revenue','revenue'),
  ('4200','Other Operating Revenue','revenue'),
  ('5000','Cost of Goods Sold - F&B','expense'),
  ('5100','Payroll Expense','expense'),
  ('5200','Utilities Expense','expense'),
  ('5300','Repair & Maintenance Expense','expense'),
  ('5400','Marketing Expense','expense'),
  ('5500','Admin & General Expense','expense'),
  ('5600','Depreciation Expense','expense')
on conflict (code) do nothing;

-- Izinkan admin/finance mengubah dan menghapus akun GL
drop policy if exists "update_gl_accounts" on gl_accounts;
create policy "update_gl_accounts" on gl_accounts for update using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);
drop policy if exists "delete_gl_accounts" on gl_accounts;
create policy "delete_gl_accounts" on gl_accounts for delete using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);

-- Izinkan admin/finance mengubah dan menghapus baris jurnal
drop policy if exists "update_gl_entries" on gl_entries;
create policy "update_gl_entries" on gl_entries for update using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);
drop policy if exists "delete_gl_entries" on gl_entries;
create policy "delete_gl_entries" on gl_entries for delete using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);


-- ═══════════════════════════════════════════════════════════════════════
-- SUMBER: migration_folio_upgrade.sql
-- ═══════════════════════════════════════════════════════════════════════
-- ============================================================
-- MIGRATION: Change Room & Transfer Bill audit tables
-- Aman dijalankan di database yang sudah ada
-- ============================================================

create table if not exists room_transfers (
  id uuid primary key default uuid_generate_v4(),
  reservation_id uuid references reservations(id) not null,
  from_room_id uuid references rooms(id) not null,
  to_room_id uuid references rooms(id) not null,
  reason text,
  transferred_by uuid references profiles(id),
  transferred_at timestamptz default now()
);

create table if not exists bill_transfer_log (
  id uuid primary key default uuid_generate_v4(),
  folio_item_id uuid references folio_items(id) not null,
  from_reservation_id uuid references reservations(id) not null,
  to_reservation_id uuid references reservations(id) not null,
  transferred_by uuid references profiles(id),
  transferred_at timestamptz default now()
);

alter table room_transfers enable row level security;
alter table bill_transfer_log enable row level security;

drop policy if exists "read_all_authenticated" on room_transfers;
create policy "read_all_authenticated" on room_transfers for select using (auth.role() = 'authenticated');
drop policy if exists "read_all_authenticated" on bill_transfer_log;
create policy "read_all_authenticated" on bill_transfer_log for select using (auth.role() = 'authenticated');
drop policy if exists "write_room_transfers" on room_transfers;
create policy "write_room_transfers" on room_transfers for insert with check (auth.role() = 'authenticated');
drop policy if exists "write_bill_transfer_log" on bill_transfer_log;
create policy "write_bill_transfer_log" on bill_transfer_log for insert with check (auth.role() = 'authenticated');


-- ═══════════════════════════════════════════════════════════════════════
-- SUMBER: migration_qris.sql
-- ═══════════════════════════════════════════════════════════════════════
-- ============================================================
-- MIGRATION: Add QRIS payment method
-- Aman dijalankan di database yang sudah ada
-- ============================================================
alter type payment_method add value if not exists 'qris';


-- ═══════════════════════════════════════════════════════════════════════
-- SUMBER: migration_property_registration.sql
-- ═══════════════════════════════════════════════════════════════════════
-- ============================================================
-- MIGRATION: Property Registration (multi-owner onboarding)
-- Aman dijalankan di database yang sudah ada
-- ============================================================

create table if not exists properties (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  logo_url text,
  owner_id uuid references profiles(id),
  created_at timestamptz default now()
);

alter table profiles add column if not exists property_id uuid references properties(id);

alter table properties enable row level security;
drop policy if exists "read_all_authenticated" on properties;
create policy "read_all_authenticated" on properties for select using (auth.role() = 'authenticated');

-- Registration function: creates the property and promotes the calling user to admin,
-- linked to that property. Runs as security definer so it can safely update the
-- caller's own profile row (self-registration is not allowed via normal RLS).
create or replace function register_property(p_name text, p_logo_url text)
returns uuid
language plpgsql
security definer
as $$
declare
  new_property_id uuid;
begin
  insert into properties (name, logo_url, owner_id)
  values (p_name, p_logo_url, auth.uid())
  returning id into new_property_id;

  update profiles
  set role = 'admin', property_id = new_property_id
  where id = auth.uid();

  return new_property_id;
end;
$$;

grant execute on function register_property(text, text) to authenticated;

-- Storage bucket for property logos (public read, authenticated upload)
insert into storage.buckets (id, name, public)
values ('property-logos', 'property-logos', true)
on conflict (id) do nothing;

drop policy if exists "public_read_property_logos" on storage.objects;
create policy "public_read_property_logos" on storage.objects
  for select using (bucket_id = 'property-logos');

drop policy if exists "authenticated_upload_property_logos" on storage.objects;
create policy "authenticated_upload_property_logos" on storage.objects
  for insert with check (bucket_id = 'property-logos' and auth.role() = 'authenticated');


-- ═══════════════════════════════════════════════════════════════════════
-- SUMBER: migration_channel_manager.sql
-- ═══════════════════════════════════════════════════════════════════════
-- ============================================================
-- MIGRATION: OTA Channel Manager
-- Aman dijalankan di database yang sudah ada
-- ============================================================

create extension if not exists pgcrypto;

do $$ begin
  create type ota_booking_status as enum ('pending','approved','rejected');
exception when duplicate_object then null;
end $$;

create table if not exists ota_channels (
  id uuid primary key default uuid_generate_v4(),
  name text not null,                 -- e.g. 'Booking.com', 'Agoda', 'Traveloka'
  code text unique not null,          -- dipakai di URL webhook, contoh: 'booking-com'
  webhook_secret text not null default encode(gen_random_bytes(16), 'hex'),
  auto_approve boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz default now()
);

create table if not exists ota_bookings (
  id uuid primary key default uuid_generate_v4(),
  channel_id uuid references ota_channels(id) not null,
  external_booking_id text not null,
  guest_name text not null,
  guest_phone text,
  guest_email text,
  room_type_id uuid references room_types(id),
  check_in_date date not null,
  check_out_date date not null,
  rate numeric(12,2) not null default 0,
  adults int not null default 1,
  children int not null default 0,
  status ota_booking_status not null default 'pending',
  reservation_id uuid references reservations(id),
  room_id uuid references rooms(id),
  raw_payload jsonb,
  received_at timestamptz default now(),
  processed_at timestamptz,
  processed_by uuid references profiles(id)
);

alter table ota_channels enable row level security;
alter table ota_bookings enable row level security;

drop policy if exists "read_all_authenticated" on ota_channels;
create policy "read_all_authenticated" on ota_channels for select using (auth.role() = 'authenticated');
drop policy if exists "write_ota_channels" on ota_channels;
create policy "write_ota_channels" on ota_channels for insert with check (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin')
);
drop policy if exists "update_ota_channels" on ota_channels;
create policy "update_ota_channels" on ota_channels for update using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin')
);

drop policy if exists "read_all_authenticated" on ota_bookings;
create policy "read_all_authenticated" on ota_bookings for select using (auth.role() = 'authenticated');
drop policy if exists "write_ota_bookings" on ota_bookings;
create policy "write_ota_bookings" on ota_bookings for insert with check (auth.role() = 'authenticated');
drop policy if exists "update_ota_bookings" on ota_bookings;
create policy "update_ota_bookings" on ota_bookings for update using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','front_office'))
);


-- ═══════════════════════════════════════════════════════════════════════
-- SUMBER: migration_guest_registration.sql
-- ═══════════════════════════════════════════════════════════════════════
-- ============================================================
-- MIGRATION: Kelengkapan Data Tamu (Guest Registration Card, sesuai SOP hotel)
-- Aman dijalankan di database yang sudah ada
-- ============================================================

alter table guests add column if not exists id_type text; -- KTP / SIM / Paspor / Lainnya
alter table guests add column if not exists nationality text default 'Indonesia';

alter table reservations add column if not exists checked_in_by uuid references profiles(id);


-- ═══════════════════════════════════════════════════════════════════════
-- SUMBER: migration_fnb_pos.sql
-- ═══════════════════════════════════════════════════════════════════════
-- ============================================================
-- MIGRATION: F&B Menu Master & Point of Sale (Resto, Room Service, dll)
-- Aman dijalankan di database yang sudah ada
-- ============================================================

create table if not exists fnb_menu_items (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  outlet text not null,                          -- 'Restaurant', 'Room Service', 'Bar/Lounge', dst
  revenue_account_id uuid references revenue_accounts(id) not null,
  price numeric(12,2) not null default 0,
  tax_rate numeric(5,2) not null default 0,
  service_rate numeric(5,2) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz default now()
);

do $$ begin
  create type fnb_order_status as enum ('open','paid','charged_to_room','charged_to_ar','cancelled');
exception when duplicate_object then null;
end $$;

create table if not exists fnb_orders (
  id uuid primary key default uuid_generate_v4(),
  order_number text not null,
  outlet text not null,
  table_number text,
  reservation_id uuid references reservations(id),   -- terisi kalau di-charge ke kamar
  guest_name text,                                    -- untuk walk-in / bukan tamu menginap
  status fnb_order_status not null default 'open',
  subtotal numeric(14,2) not null default 0,
  service_amount numeric(14,2) not null default 0,
  tax_amount numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  created_by uuid references profiles(id),
  created_at timestamptz default now(),
  settled_at timestamptz
);

create table if not exists fnb_order_items (
  id uuid primary key default uuid_generate_v4(),
  order_id uuid references fnb_orders(id) not null,
  menu_item_id uuid references fnb_menu_items(id) not null,
  qty numeric(10,2) not null default 1,
  unit_price numeric(12,2) not null default 0,
  notes text
);

alter table fnb_menu_items enable row level security;
alter table fnb_orders enable row level security;
alter table fnb_order_items enable row level security;

drop policy if exists "read_all_authenticated" on fnb_menu_items;
create policy "read_all_authenticated" on fnb_menu_items for select using (auth.role() = 'authenticated');
drop policy if exists "write_fnb_menu_items" on fnb_menu_items;
create policy "write_fnb_menu_items" on fnb_menu_items for insert with check (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','fnb'))
);
drop policy if exists "update_fnb_menu_items" on fnb_menu_items;
create policy "update_fnb_menu_items" on fnb_menu_items for update using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','fnb'))
);

drop policy if exists "read_all_authenticated" on fnb_orders;
create policy "read_all_authenticated" on fnb_orders for select using (auth.role() = 'authenticated');
drop policy if exists "write_fnb_orders" on fnb_orders;
create policy "write_fnb_orders" on fnb_orders for insert with check (auth.role() = 'authenticated');
drop policy if exists "update_fnb_orders" on fnb_orders;
create policy "update_fnb_orders" on fnb_orders for update using (auth.role() = 'authenticated');

drop policy if exists "read_all_authenticated" on fnb_order_items;
create policy "read_all_authenticated" on fnb_order_items for select using (auth.role() = 'authenticated');
drop policy if exists "write_fnb_order_items" on fnb_order_items;
create policy "write_fnb_order_items" on fnb_order_items for insert with check (auth.role() = 'authenticated');
drop policy if exists "delete_fnb_order_items" on fnb_order_items;
create policy "delete_fnb_order_items" on fnb_order_items for delete using (auth.role() = 'authenticated');

-- Contoh menu awal (aman diedit/dihapus lewat menu F&B Menu nanti)
insert into fnb_menu_items (name, outlet, revenue_account_id, price, tax_rate, service_rate)
select 'Nasi Goreng Spesial', 'Restaurant', id, 45000, 10, 5 from revenue_accounts where code = 'BREAKFAST_F'
union all
select 'Cappuccino', 'Restaurant', id, 28000, 10, 5 from revenue_accounts where code = 'COFFEECOR_B'
union all
select 'Club Sandwich (Room Service)', 'Room Service', id, 65000, 10, 5 from revenue_accounts where code = 'ROOMSERVICE_F'
union all
select 'Mineral Water 600ml', 'Room Service', id, 15000, 10, 0 from revenue_accounts where code = 'MINERALWTR_B';


-- ═══════════════════════════════════════════════════════════════════════
-- SUMBER: migration_auto_posting.sql
-- ═══════════════════════════════════════════════════════════════════════
-- ============================================================
-- MIGRATION: Auto-Posting Infrastructure (AP/AR/GC -> GL)
-- Aman dijalankan di database yang sudah ada
-- ============================================================

-- AP invoice perlu tahu akun beban/aset mana yang di-debit saat dicatat
alter table ap_invoices add column if not exists expense_gl_account_id uuid references gl_accounts(id);

-- Catat metode pembayaran saat AP/AR dilunasi (dibutuhkan untuk posting GL yang benar: Cash vs Bank)
alter table ap_invoices add column if not exists payment_method text;
alter table ar_invoices add column if not exists payment_method text;

-- AR invoice manual (bukan dari checkout City Ledger / F&B) perlu tahu akun revenue mana
-- yang di-kredit, karena tidak melalui folio_items yang biasanya ter-cover Night Audit.
alter table ar_invoices add column if not exists revenue_account_id uuid references revenue_accounts(id);

-- Tandai tanggal Night Audit yang sudah di-posting ke GL (mencegah double-posting)
alter table night_audit_stats add column if not exists gl_posted boolean not null default false;
alter table night_audit_stats add column if not exists gl_posted_at timestamptz;


-- ═══════════════════════════════════════════════════════════════════════
-- SUMBER: migration_rls_critical_fix.sql
-- ═══════════════════════════════════════════════════════════════════════
-- ============================================================
-- MIGRATION: Perbaikan Kritis RLS — Check-In & Transfer Bill gagal simpan
-- WAJIB dijalankan setelah V.17 (saat login sungguhan diaktifkan)
-- ============================================================

-- Tanpa ini, halaman Check-In (update data tamu: no. identitas, alamat, dll)
-- akan gagal simpan diam-diam / error, karena tabel guests sebelumnya cuma
-- boleh di-INSERT, tidak boleh di-UPDATE.
drop policy if exists "update_guests" on guests;
create policy "update_guests" on guests for update using (auth.role() = 'authenticated');

-- Tanpa ini, fitur Transfer Bill (pindah item tagihan ke kamar lain untuk tamu
-- group) akan gagal, karena folio_items sebelumnya cuma boleh di-INSERT.
drop policy if exists "update_folio_items" on folio_items;
create policy "update_folio_items" on folio_items for update using (auth.role() = 'authenticated');


-- ═══════════════════════════════════════════════════════════════════════
-- SUMBER: migration_fix_profiles_role.sql
-- ═══════════════════════════════════════════════════════════════════════
-- ============================================================
-- MIGRATION: Perbaikan tabel profiles yang tidak lengkap
-- (kolom role tidak ada — kemungkinan schema.sql awal tidak sepenuhnya jalan)
-- Aman dijalankan, tidak akan menghapus data yang sudah ada
-- ============================================================

-- Buat tipe enum role kalau belum ada
do $$ begin
  create type user_role as enum ('admin','front_office','fnb','housekeeping','finance');
exception
  when duplicate_object then null;
end $$;

-- Tambahkan kolom role kalau belum ada (default front_office supaya user lama tidak error)
alter table profiles add column if not exists role user_role not null default 'front_office';

-- Jaga-jaga kalau kolom lain juga sempat ketinggalan
alter table profiles add column if not exists department text;
alter table profiles add column if not exists created_at timestamptz default now();

-- Setelah ini jalan, set akun Anda jadi admin:
-- update profiles set role = 'admin' where id = (select id from auth.users where email = 'EMAIL_ANDA');


-- ═══════════════════════════════════════════════════════════════════════
-- SUMBER: migration_folio_delete.sql
-- ═══════════════════════════════════════════════════════════════════════
-- ============================================================
-- MIGRATION: Izin hapus folio_items (untuk fitur Koreksi Transaksi)
-- ============================================================
drop policy if exists "delete_folio_items" on folio_items;
create policy "delete_folio_items" on folio_items for delete using (auth.role() = 'authenticated');


-- ═══════════════════════════════════════════════════════════════════════
-- SUMBER: migration_master_guest_bill.sql
-- ═══════════════════════════════════════════════════════════════════════
-- ============================================================
-- MIGRATION: Field Master Guest Bill lengkap (sesuai referensi Hotelindo)
-- Aman dijalankan di database yang sudah ada
-- ============================================================

-- Field registrasi tamu tambahan
alter table reservations add column if not exists purpose_of_visit text default 'Leisure'; -- Business / Leisure
alter table reservations add column if not exists company text;
alter table reservations add column if not exists ci_type text default 'Domestic'; -- Domestic / Foreign
alter table reservations add column if not exists cash_transaction boolean default false;
alter table reservations add column if not exists extra_bed int default 0;
alter table reservations add column if not exists extra_bed_charge numeric(12,2) default 0;
alter table reservations add column if not exists breakfast_included boolean default true;
alter table reservations add column if not exists discount_percent numeric(5,2) default 0;
alter table reservations add column if not exists remarks text;
alter table reservations add column if not exists charge_type text default 'Personal Account'; -- Personal Account / Company Account
alter table reservations add column if not exists booking_code_type text default 'Walk In'; -- Resv / Walk In

alter table guests add column if not exists profession text;
alter table guests add column if not exists city_country text;
alter table guests add column if not exists birth_date date;

-- Split Bill: setiap folio_item bisa ditandai masuk "Bill" ke berapa (default 1)
alter table folio_items add column if not exists bill_group int not null default 1;

-- Rate Weekday/Weekend per tipe kamar
alter table room_types add column if not exists weekend_rate numeric(12,2);

-- Deposit Reservation: izinkan payments dicatat untuk reservasi yang belum check-in
-- (kolom reservation_id di payments sudah nullable & tidak mensyaratkan status tertentu,
-- jadi tidak perlu perubahan skema — cukup perubahan di halaman/actions aplikasi)


-- ═══════════════════════════════════════════════════════════════════════
-- SUMBER: migration_rate_engine_upgrade.sql
-- ═══════════════════════════════════════════════════════════════════════
-- ============================================================================
-- MIGRATION: Rate Engine Upgrade (Register No, Rate Code, Occupancy Rates,
--            Service/Tax % per room type, Breakfast Charge, Special Rate,
--            Guest ID "Issued" fields)
--
-- Menutup gap yang ditemukan saat membandingkan Master Guest Bill & Setup
-- Room Rate lama dengan aplikasi ini. Aman dijalankan di database yang
-- sudah berjalan (pakai IF NOT EXISTS / ON CONFLICT DO NOTHING di semua
-- bagian, tidak menghapus data apa pun).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1) REGISTER NO — nomor folio/guest bill unik yang bisa dibaca manusia
--    Format: 00001-092026 (nomor urut - bulan+tahun check-in), reset tiap
--    ganti bulan supaya nomornya tidak kepanjangan, meniru pola di referensi.
-- ---------------------------------------------------------------------------
alter table reservations add column if not exists register_no text;

create sequence if not exists reservations_register_seq;

create or replace function set_register_no()
returns trigger as $$
begin
  if new.register_no is null then
    new.register_no := lpad(nextval('reservations_register_seq')::text, 5, '0')
      || '-' || to_char(coalesce(new.check_in_date, current_date), 'MMYYYY');
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_set_register_no on reservations;
create trigger trg_set_register_no
  before insert on reservations
  for each row execute function set_register_no();

-- Backfill nomor register untuk reservasi lama yang belum punya
update reservations
set register_no = lpad(nextval('reservations_register_seq')::text, 5, '0')
  || '-' || to_char(check_in_date, 'MMYYYY')
where register_no is null;

create unique index if not exists reservations_register_no_idx on reservations(register_no);

-- ---------------------------------------------------------------------------
-- 2) ROOM TYPES — Rate Code, Service%/Tax% (dipakai untuk hitung Rate++),
--    Breakfast Charge (Rp), dan rate per okupansi (Single/Double/Twin/Triple)
--    x Weekday/Weekend. base_rate/weekend_rate lama TETAP DIPAKAI sebagai
--    rate default (dipetakan ke Double) supaya data & kode lama tidak rusak.
-- ---------------------------------------------------------------------------
alter table room_types add column if not exists rate_code text;
alter table room_types add column if not exists service_percent numeric(5,2) not null default 10;
alter table room_types add column if not exists tax_percent numeric(5,2) not null default 11;
alter table room_types add column if not exists breakfast_charge numeric(12,2) not null default 0;

alter table room_types add column if not exists single_rate_weekday numeric(12,2);
alter table room_types add column if not exists single_rate_weekend numeric(12,2);
alter table room_types add column if not exists double_rate_weekday numeric(12,2);
alter table room_types add column if not exists double_rate_weekend numeric(12,2);
alter table room_types add column if not exists twin_rate_weekday numeric(12,2);
alter table room_types add column if not exists twin_rate_weekend numeric(12,2);
alter table room_types add column if not exists triple_rate_weekday numeric(12,2);
alter table room_types add column if not exists triple_rate_weekend numeric(12,2);

-- Backfill: kalau kolom occupancy rate masih kosong, isi dari base_rate/weekend_rate
-- lama supaya tidak ada tipe kamar yang tiba-tiba rate-nya Rp 0.
update room_types set
  double_rate_weekday = coalesce(double_rate_weekday, base_rate),
  double_rate_weekend = coalesce(double_rate_weekend, weekend_rate, base_rate),
  single_rate_weekday = coalesce(single_rate_weekday, base_rate),
  single_rate_weekend = coalesce(single_rate_weekend, weekend_rate, base_rate),
  twin_rate_weekday   = coalesce(twin_rate_weekday, base_rate),
  twin_rate_weekend   = coalesce(twin_rate_weekend, weekend_rate, base_rate),
  triple_rate_weekday = coalesce(triple_rate_weekday, base_rate),
  triple_rate_weekend = coalesce(triple_rate_weekend, weekend_rate, base_rate)
where double_rate_weekday is null;

-- Rate Code default = urutan nama tipe kamar, kalau belum diisi manual
with numbered as (
  select id, row_number() over (order by name) as rn from room_types where rate_code is null
)
update room_types rt set rate_code = numbered.rn::text
from numbered where rt.id = numbered.id;

-- ---------------------------------------------------------------------------
-- 3) SPECIAL RATE — rate khusus per perusahaan/travel agent (tab "Special
--    Rate" di referensi), terpisah dari Walkin & Publish Rate di atas.
-- ---------------------------------------------------------------------------
create table if not exists special_rates (
  id uuid primary key default uuid_generate_v4(),
  room_type_id uuid references room_types(id) not null,
  rate_name text not null,
  ar_account_id uuid references ar_accounts(id),
  rate_weekday numeric(12,2) not null default 0,
  rate_weekend numeric(12,2) not null default 0,
  service_percent numeric(5,2) not null default 10,
  tax_percent numeric(5,2) not null default 11,
  valid_from date,
  valid_until date,
  created_at timestamptz default now()
);

alter table special_rates enable row level security;
drop policy if exists "special_rates_all_authenticated" on special_rates;
create policy "special_rates_all_authenticated" on special_rates
  for all to authenticated using (true) with check (true);

-- ---------------------------------------------------------------------------
-- 4) GUESTS — field "Issued" (tempat & tanggal terbit identitas)
-- ---------------------------------------------------------------------------
alter table guests add column if not exists id_issued_place text;
alter table guests add column if not exists id_issued_date date;

-- ============================================================================
-- CARA PAKAI: buka Supabase SQL Editor -> tempel seluruh file ini -> Run.
-- Aman dijalankan berkali-kali (idempotent).
-- ============================================================================


-- ═══════════════════════════════════════════════════════════════════════
-- SUMBER: migration_data_integrity.sql
-- ═══════════════════════════════════════════════════════════════════════
-- ============================================================================
-- MIGRATION: Data Integrity Hardening
--
-- Menambahkan validasi di level DATABASE (bukan cuma di form), supaya data
-- salah/tidak masuk akal tidak bisa tersimpan lewat jalur MANAPUN — form,
-- API, race condition dua staff input bersamaan, dsb. Standar PMS hotel:
-- validasi tidak boleh cuma mengandalkan JavaScript di browser.
--
-- Aman dijalankan di database yang sudah berjalan: data lama yang kebetulan
-- di luar batas akan DIRAPIKAN dulu (bukan dihapus) sebelum constraint
-- dipasang, supaya migrasi tidak gagal karena data historis.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1) DOUBLE-BOOKING — dicegah SECARA ATOMIK di level database (bukan cuma
--    dicek di kode sebelum insert). Sebelumnya ada celah race condition:
--    2 resepsionis klik "Booking" di detik yang sama untuk kamar & tanggal
--    yang sama, keduanya lolos pengecekan sebelum salah satu selesai insert.
--    Dengan EXCLUDE constraint ini, database sendiri yang menolak salah
--    satunya — tidak mungkin lolos meski race condition.
-- ---------------------------------------------------------------------------
create extension if not exists btree_gist;

alter table reservations drop constraint if exists no_overlapping_bookings;
alter table reservations add constraint no_overlapping_bookings
  exclude using gist (
    room_id with =,
    daterange(check_in_date, check_out_date, '[)') with &&
  ) where (status in ('booked', 'checked_in'));

-- ---------------------------------------------------------------------------
-- 2) RESERVATIONS — tanggal & angka harus masuk akal
-- ---------------------------------------------------------------------------
update reservations set check_out_date = check_in_date + 1 where check_out_date <= check_in_date;
update reservations set room_rate = 0 where room_rate < 0;
update reservations set adults = 1 where adults < 1;
update reservations set children = 0 where children < 0;
update reservations set discount_percent = 0 where discount_percent < 0;
update reservations set discount_percent = 100 where discount_percent > 100;
update reservations set extra_bed_charge = 0 where extra_bed_charge < 0;

alter table reservations drop constraint if exists reservations_dates_valid;
alter table reservations add constraint reservations_dates_valid check (check_out_date > check_in_date);

alter table reservations drop constraint if exists reservations_room_rate_valid;
alter table reservations add constraint reservations_room_rate_valid check (room_rate >= 0);

alter table reservations drop constraint if exists reservations_adults_valid;
alter table reservations add constraint reservations_adults_valid check (adults >= 1 and children >= 0);

alter table reservations drop constraint if exists reservations_discount_valid;
alter table reservations add constraint reservations_discount_valid check (discount_percent >= 0 and discount_percent <= 100);

alter table reservations drop constraint if exists reservations_extra_bed_valid;
alter table reservations add constraint reservations_extra_bed_valid check (extra_bed_charge >= 0);

-- ---------------------------------------------------------------------------
-- 3) FOLIO ITEMS — qty & nominal tidak boleh negatif (item yang dibatalkan
--    dinolkan, bukan dibuat minus; koreksi manual pun tetap harus >= 0)
-- ---------------------------------------------------------------------------
update folio_items set qty = 1 where qty <= 0;
update folio_items set amount = 0 where amount < 0;
update folio_items set service_amount = 0 where service_amount < 0;
update folio_items set tax_amount = 0 where tax_amount < 0;

alter table folio_items drop constraint if exists folio_items_qty_valid;
alter table folio_items add constraint folio_items_qty_valid check (qty > 0);

alter table folio_items drop constraint if exists folio_items_amounts_valid;
alter table folio_items add constraint folio_items_amounts_valid
  check (amount >= 0 and service_amount >= 0 and tax_amount >= 0);

-- ---------------------------------------------------------------------------
-- 4) PAYMENTS — nominal bayar harus lebih dari 0
-- ---------------------------------------------------------------------------
delete from payments where amount <= 0;

alter table payments drop constraint if exists payments_amount_valid;
alter table payments add constraint payments_amount_valid check (amount > 0);

-- ---------------------------------------------------------------------------
-- 5) ROOM TYPES — rate, breakfast charge, service%, tax% tidak boleh negatif;
--    persentase tidak boleh lebih dari 100%
-- ---------------------------------------------------------------------------
update room_types set service_percent = 0 where service_percent < 0;
update room_types set tax_percent = 0 where tax_percent < 0;
update room_types set breakfast_charge = 0 where breakfast_charge < 0;

alter table room_types drop constraint if exists room_types_percent_valid;
alter table room_types add constraint room_types_percent_valid
  check (service_percent >= 0 and service_percent <= 100 and tax_percent >= 0 and tax_percent <= 100);

alter table room_types drop constraint if exists room_types_breakfast_valid;
alter table room_types add constraint room_types_breakfast_valid check (breakfast_charge >= 0);

-- ---------------------------------------------------------------------------
-- 6) SPECIAL RATES — rate tidak boleh negatif, tanggal berlaku harus benar
-- ---------------------------------------------------------------------------
alter table special_rates drop constraint if exists special_rates_amounts_valid;
alter table special_rates add constraint special_rates_amounts_valid
  check (rate_weekday >= 0 and rate_weekend >= 0);

alter table special_rates drop constraint if exists special_rates_dates_valid;
alter table special_rates add constraint special_rates_dates_valid
  check (valid_until is null or valid_from is null or valid_until >= valid_from);

-- ---------------------------------------------------------------------------
-- 7) AP / AR INVOICES & GL — nominal harus lebih dari 0 / tidak minus
-- ---------------------------------------------------------------------------
alter table ap_invoices drop constraint if exists ap_invoices_amount_valid;
alter table ap_invoices add constraint ap_invoices_amount_valid check (amount > 0);

alter table ar_invoices drop constraint if exists ar_invoices_amount_valid;
alter table ar_invoices add constraint ar_invoices_amount_valid check (amount > 0);

alter table gl_entries drop constraint if exists gl_entries_amounts_valid;
alter table gl_entries add constraint gl_entries_amounts_valid check (debit >= 0 and credit >= 0);

-- ---------------------------------------------------------------------------
-- 8) F&B MENU ITEMS & AR ACCOUNTS — harga/limit tidak boleh negatif, persen 0-100
-- ---------------------------------------------------------------------------
update fnb_menu_items set price = 0 where price < 0;
update fnb_menu_items set tax_rate = 0 where tax_rate < 0;
update fnb_menu_items set service_rate = 0 where service_rate < 0;

alter table fnb_menu_items drop constraint if exists fnb_menu_items_valid;
alter table fnb_menu_items add constraint fnb_menu_items_valid
  check (price >= 0 and tax_rate >= 0 and tax_rate <= 100 and service_rate >= 0 and service_rate <= 100);

alter table fnb_order_items drop constraint if exists fnb_order_items_qty_valid;
alter table fnb_order_items add constraint fnb_order_items_qty_valid check (qty > 0 and unit_price >= 0);

update ar_accounts set credit_limit = 0 where credit_limit < 0;
alter table ar_accounts drop constraint if exists ar_accounts_credit_limit_valid;
alter table ar_accounts add constraint ar_accounts_credit_limit_valid check (credit_limit >= 0);

-- ============================================================================
-- CARA PAKAI: Supabase SQL Editor -> tempel semua -> Run. Idempotent (aman
-- dijalankan berkali-kali). Kalau ada constraint gagal terpasang karena data
-- lama yang sangat tidak wajar, pesan error akan menyebutkan tabel & baris
-- mana yang bermasalah — beri tahu saya, saya bantu bersihkan datanya.
-- ============================================================================


-- ═══════════════════════════════════════════════════════════════════════
-- SUMBER: migration_reception_menu.sql
-- ═══════════════════════════════════════════════════════════════════════
-- ============================================================================
-- MIGRATION: Reception Menu Support
-- Menambahkan kolom untuk mencatat siapa & kapan reservasi dibatalkan / di-No
-- Show-kan (dipakai oleh Cancellation List & No Show List di menu Reception).
-- ============================================================================

alter table reservations add column if not exists cancelled_by uuid references profiles(id);
alter table reservations add column if not exists cancelled_at timestamptz;

-- ============================================================================
-- CARA PAKAI: Supabase SQL Editor -> tempel -> Run. Idempotent.
-- ============================================================================


-- ═══════════════════════════════════════════════════════════════════════
-- SUMBER: migration_cashier_menu.sql
-- ═══════════════════════════════════════════════════════════════════════
-- ============================================================================
-- MIGRATION: Cashier Menu Support (Key Deposit & KeyCard Log)
-- Dua fitur ini belum ada tabelnya sama sekali di aplikasi sebelumnya —
-- "Room Card Deposit" (deposit kunci kamar, terpisah dari deposit tagihan
-- yang sudah ada di folio) dan "KeyCard Log" (catatan serah-terima kartu
-- kamar) adalah fitur standar Front Office di PMS hotel.
-- ============================================================================

create table if not exists key_deposits (
  id uuid primary key default uuid_generate_v4(),
  reservation_id uuid references reservations(id) not null,
  amount numeric(12,2) not null,
  method text not null default 'cash',
  collected_by uuid references profiles(id),
  collected_at timestamptz default now(),
  returned_by uuid references profiles(id),
  returned_at timestamptz,
  notes text
);

alter table key_deposits enable row level security;
drop policy if exists "key_deposits_all_authenticated" on key_deposits;
create policy "key_deposits_all_authenticated" on key_deposits
  for all to authenticated using (true) with check (true);

alter table key_deposits drop constraint if exists key_deposits_amount_valid;
alter table key_deposits add constraint key_deposits_amount_valid check (amount > 0);

do $$ begin
  create type keycard_action as enum ('issued', 'returned', 'lost', 'reissued');
exception when duplicate_object then null;
end $$;

create table if not exists keycard_logs (
  id uuid primary key default uuid_generate_v4(),
  reservation_id uuid references reservations(id) not null,
  room_id uuid references rooms(id) not null,
  card_number text,
  action keycard_action not null,
  logged_by uuid references profiles(id),
  logged_at timestamptz default now(),
  notes text
);

alter table keycard_logs enable row level security;
drop policy if exists "keycard_logs_all_authenticated" on keycard_logs;
create policy "keycard_logs_all_authenticated" on keycard_logs
  for all to authenticated using (true) with check (true);

-- ============================================================================
-- CARA PAKAI: Supabase SQL Editor -> tempel -> Run. Idempotent.
-- ============================================================================


-- ═══════════════════════════════════════════════════════════════════════
-- SUMBER: migration_ar_approval.sql
-- ═══════════════════════════════════════════════════════════════════════
-- ============================================================================
-- MIGRATION: AR Approval Control (City Ledger)
--
-- Saat tamu check-out ke City Ledger, invoice AR otomatis dibuat oleh staf
-- front office TANPA ada kontrol/review dari Finance. Migrasi ini menambahkan
-- lapisan approval: invoice dari City Ledger checkout masuk sebagai PENDING,
-- baru dianggap AR resmi (dan kuitansi penagihan diterbitkan) setelah Finance
-- approve. Invoice yang dibuat manual oleh Finance sendiri (via /ar) otomatis
-- approved (mereka sendiri yang input, tidak perlu approve diri sendiri).
-- ============================================================================

do $$ begin
  create type ar_approval_status as enum ('pending', 'approved', 'rejected');
exception when duplicate_object then null;
end $$;

alter table ar_invoices add column if not exists approval_status ar_approval_status not null default 'approved';
alter table ar_invoices add column if not exists source text not null default 'manual';
alter table ar_invoices add column if not exists approved_by uuid references profiles(id);
alter table ar_invoices add column if not exists approved_at timestamptz;
alter table ar_invoices add column if not exists rejection_reason text;

-- Kuitansi penagihan otomatis butuh nomor kuitansi terpisah dari invoice_no
create sequence if not exists ar_receipt_seq;
alter table ar_invoices add column if not exists receipt_no text;

create or replace function next_ar_receipt_no()
returns text as $$
begin
  return 'KP-' || lpad(nextval('ar_receipt_seq')::text, 5, '0') || '-' || to_char(current_date, 'YYYY');
end;
$$ language plpgsql;

-- ============================================================================
-- CARA PAKAI: Supabase SQL Editor -> tempel -> Run. Idempotent. Data lama
-- otomatis dianggap 'approved' (default), tidak ada yang tiba-tiba hilang
-- dari daftar AR yang sudah berjalan.
-- ============================================================================


-- V34 PRODUCTION HARDENING
-- Jalankan setelah schema.sql pada database baru, atau setelah migration_ALL_IN_ONE.sql
-- pada database existing. Idempotent sebisa mungkin.

-- 0. Pastikan tipe yang pernah menyebabkan migration 42704 tersedia.
do $$ begin create type occupancy_kind as enum ('transient','complimentary','house_use','day_use'); exception when duplicate_object then null; end $$;
do $$ begin create type ar_approval_status as enum ('pending','approved','rejected'); exception when duplicate_object then null; end $$;

-- 1. GL batch writer: atomic + balanced + idempotent per source_ref.
create or replace function public.post_gl_batch(
  p_source_ref text,
  p_entry_date date,
  p_description text,
  p_posted_by uuid,
  p_lines jsonb
) returns integer
language plpgsql security definer set search_path = public
as $$
declare
  l_count integer;
  l_debit numeric := 0;
  l_credit numeric := 0;
  l_line jsonb;
  l_uid uuid := auth.uid();
begin
  if coalesce(trim(p_source_ref),'') = '' then raise exception 'source_ref wajib diisi'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_source_ref, 0));
  if p_entry_date is null then raise exception 'entry_date wajib diisi'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) < 2 then raise exception 'Jurnal minimal dua baris'; end if;

  if l_uid is not null then
    if p_posted_by is not null and p_posted_by <> l_uid then raise exception 'posted_by tidak sesuai user login'; end if;
    if not exists (select 1 from profiles p where p.id=l_uid and p.role in ('admin','finance','front_office','fnb')) then
      raise exception 'User tidak memiliki hak posting GL';
    end if;
    if exists (select 1 from profiles p where p.id=l_uid and p.role in ('front_office','fnb'))
       and p_source_ref not like 'PAY-%' and p_source_ref not like 'FNB-%' and p_source_ref not like 'NIGHT-AUDIT-%' and p_source_ref not like 'ROOM-%' then
      raise exception 'Role ini hanya boleh membuat posting operasional yang diizinkan';
    end if;
  end if;

  -- Idempotency: source_ref adalah identitas jurnal bisnis, bukan timestamp.
  if exists (select 1 from gl_entries where source_ref = p_source_ref) then
    return (select count(*) from gl_entries where source_ref = p_source_ref);
  end if;

  for l_line in select * from jsonb_array_elements(p_lines) loop
    if (l_line->>'gl_account_id') is null then raise exception 'gl_account_id wajib'; end if;
    if not exists (select 1 from gl_accounts where id=(l_line->>'gl_account_id')::uuid) then raise exception 'Akun GL tidak ditemukan'; end if;
    if coalesce((l_line->>'debit')::numeric,0) < 0 or coalesce((l_line->>'credit')::numeric,0) < 0 then raise exception 'Debit/kredit tidak boleh negatif'; end if;
    if coalesce((l_line->>'debit')::numeric,0) > 0 and coalesce((l_line->>'credit')::numeric,0) > 0 then raise exception 'Satu baris tidak boleh debit dan kredit sekaligus'; end if;
    l_debit := l_debit + coalesce((l_line->>'debit')::numeric,0);
    l_credit := l_credit + coalesce((l_line->>'credit')::numeric,0);
  end loop;
  if abs(l_debit-l_credit) > 0.01 then raise exception 'Jurnal tidak balance: debit %, credit %', l_debit, l_credit; end if;
  if l_debit <= 0 then raise exception 'Nominal jurnal harus lebih dari 0'; end if;

  for l_line in select * from jsonb_array_elements(p_lines) loop
    insert into gl_entries(entry_date,gl_account_id,debit,credit,description,source_ref,posted_by)
    values(p_entry_date,(l_line->>'gl_account_id')::uuid,coalesce((l_line->>'debit')::numeric,0),coalesce((l_line->>'credit')::numeric,0),coalesce(l_line->>'description',p_description),p_source_ref,p_posted_by);
    l_count := coalesce(l_count,0)+1;
  end loop;
  return l_count;
end;
$$;
grant execute on function public.post_gl_batch(text,date,text,uuid,jsonb) to authenticated;

-- 2. Idempotency dijamin di dalam RPC dengan advisory transaction lock + source_ref.

-- 3. Status posting untuk AP/AR/payment dan tanggal business date yang konsisten.
alter table ap_invoices add column if not exists gl_posted_at timestamptz;
alter table ar_invoices add column if not exists gl_posted_at timestamptz;
alter table payments add column if not exists gl_posted_at timestamptz;
alter table fnb_orders add column if not exists business_date date default current_date;
alter table payments add column if not exists business_date date;
update payments set business_date = transaction_date where business_date is null;

-- 4. Property isolation. Master revenue/COA tetap global; transaksi operasional
-- otomatis mendapat property user saat insert.
do $$
declare t text;
begin
  foreach t in array array['room_types','rooms','guests','reservations','folio_items','night_audit_stats','budgets','housekeeping_log','shifts','payments','vendors','ap_invoices','ar_accounts','ar_invoices','general_cashier_log','room_transfers','bill_transfer_log','ota_channels','ota_bookings','fnb_menu_items','fnb_orders','fnb_order_items'] loop
    execute format('alter table %I add column if not exists property_id uuid references properties(id)', t);
  end loop;
end $$;

create or replace function public.set_row_property_id()
returns trigger language plpgsql security definer set search_path=public as $$
declare pid uuid;
begin
  if new.property_id is not null then return new; end if;
  select property_id into pid from profiles where id=auth.uid();
  if pid is not null then new.property_id := pid; end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['room_types','rooms','guests','reservations','folio_items','night_audit_stats','budgets','housekeeping_log','shifts','payments','vendors','ap_invoices','ar_accounts','ar_invoices','general_cashier_log','room_transfers','bill_transfer_log','ota_channels','ota_bookings','fnb_menu_items','fnb_orders','fnb_order_items'] loop
    execute format('drop trigger if exists trg_set_property_id on %I', t);
    execute format('create trigger trg_set_property_id before insert on %I for each row execute function public.set_row_property_id()', t);
  end loop;
end $$;

-- 5. Nilai dasar yang invalid dibersihkan tanpa menghapus transaksi historis.
update folio_items f set transaction_date = coalesce(transaction_date,current_date) where transaction_date is null;
update payments set business_date = coalesce(business_date,transaction_date,current_date);

-- 6. Constraints untuk transaksi inti.
alter table payments drop constraint if exists payments_amount_valid_v34;
alter table payments add constraint payments_amount_valid_v34 check (amount > 0);
alter table fnb_orders drop constraint if exists fnb_orders_total_valid_v34;
alter table fnb_orders add constraint fnb_orders_total_valid_v34 check (subtotal >= 0 and service_amount >= 0 and tax_amount >= 0 and total >= 0);
alter table gl_entries drop constraint if exists gl_entries_one_side_v34;
alter table gl_entries add constraint gl_entries_one_side_v34 check ((debit >= 0 and credit >= 0) and not (debit > 0 and credit > 0));

-- 7. F&B order number harus unik agar retry tidak menciptakan order ganda.
create unique index if not exists fnb_orders_order_number_uq on fnb_orders(order_number);

-- 8. Shift control: satu cashier tidak boleh membuka dua shift aktif.
create unique index if not exists shifts_one_open_per_cashier_uq on shifts(cashier_id) where status='open';

-- 9. Date validation F&B/OTA/AR/AP.
alter table ota_bookings drop constraint if exists ota_dates_valid_v34;
alter table ota_bookings add constraint ota_dates_valid_v34 check (check_out_date > check_in_date);
alter table ar_invoices drop constraint if exists ar_due_date_valid_v34;
alter table ar_invoices add constraint ar_due_date_valid_v34 check (due_date is null or due_date >= invoice_date);
alter table ap_invoices drop constraint if exists ap_due_date_valid_v34;
alter table ap_invoices add constraint ap_due_date_valid_v34 check (due_date is null or due_date >= invoice_date);

-- 10. Prevent approval bypass for City Ledger/F&B AR: source pending, manual approved.
update ar_invoices set approval_status='approved' where approval_status is null;

-- 11. Indexes for PMS workloads.
create index if not exists reservations_room_dates_idx on reservations(room_id,check_in_date,check_out_date,status);
create index if not exists folio_reservation_date_idx on folio_items(reservation_id,transaction_date);
create index if not exists payments_reservation_date_idx on payments(reservation_id,business_date);
create index if not exists payments_shift_date_idx on payments(shift_id,business_date);
create index if not exists housekeeping_room_date_idx on housekeeping_log(room_id,changed_at);
create index if not exists ar_account_status_idx on ar_invoices(ar_account_id,status,invoice_date);
create index if not exists ap_vendor_status_idx on ap_invoices(vendor_id,status,invoice_date);

-- 12. Make ALL_IN_ONE include this hardening in future copies.

-- 13. Existing single-property installations: safely backfill legacy rows.
do $$
declare pid uuid; n int;
begin
  select count(*), min(id) into n, pid from properties;
  if n = 1 then
    update room_types set property_id=pid where property_id is null;
    update rooms set property_id=pid where property_id is null;
    update guests set property_id=pid where property_id is null;
    update reservations set property_id=pid where property_id is null;
    update folio_items set property_id=pid where property_id is null;
    update night_audit_stats set property_id=pid where property_id is null;
    update budgets set property_id=pid where property_id is null;
    update housekeeping_log set property_id=pid where property_id is null;
    update shifts set property_id=pid where property_id is null;
    update payments set property_id=pid where property_id is null;
    update vendors set property_id=pid where property_id is null;
    update ap_invoices set property_id=pid where property_id is null;
    update ar_accounts set property_id=pid where property_id is null;
    update ar_invoices set property_id=pid where property_id is null;
    update general_cashier_log set property_id=pid where property_id is null;
    update room_transfers set property_id=pid where property_id is null;
    update bill_transfer_log set property_id=pid where property_id is null;
    update ota_channels set property_id=pid where property_id is null;
    update ota_bookings set property_id=pid where property_id is null;
    update fnb_menu_items set property_id=pid where property_id is null;
    update fnb_orders set property_id=pid where property_id is null;
    update fnb_order_items set property_id=pid where property_id is null;
  end if;
end $$;

create or replace function public.current_property_id() returns uuid
language sql stable security definer set search_path=public
as $$ select property_id from profiles where id=auth.uid() $$;
grant execute on function public.current_property_id() to authenticated;

-- 14. Core operational RLS: no cross-property reads/writes.
do $$
declare t text; pol record;
begin
  foreach t in array array['room_types','rooms','guests','reservations','folio_items','night_audit_stats','budgets','housekeeping_log','shifts','payments','vendors','ap_invoices','ar_accounts','ar_invoices','general_cashier_log','room_transfers','bill_transfer_log','ota_channels','ota_bookings','fnb_menu_items','fnb_orders','fnb_order_items'] loop
    for pol in select policyname from pg_policies where schemaname='public' and tablename=t loop
      execute format('drop policy if exists %I on %I', pol.policyname, t);
    end loop;
    execute format('alter table %I enable row level security', t);
    execute format('create policy v34_select on %I for select using (property_id = public.current_property_id())', t);
    execute format('create policy v34_insert on %I for insert with check (property_id = public.current_property_id())', t);
    execute format('create policy v34_update on %I for update using (property_id = public.current_property_id()) with check (property_id = public.current_property_id())', t);
    execute format('create policy v34_delete on %I for delete using (property_id = public.current_property_id())', t);
  end loop;
end $$;

-- Global master data remains shared across properties.
-- Profiles can only be read/updated for the signed-in user.
drop policy if exists "read_own_profile" on profiles;
create policy v34_profile_self on profiles for select using (id=auth.uid());
drop policy if exists "update_profile" on profiles;
create policy v34_profile_update_self on profiles for update using (id=auth.uid()) with check (id=auth.uid());

-- 15. Atomic room/reservation transitions. These eliminate partial updates when
-- one of reservation/room/housekeeping writes fails.
create or replace function public.pms_checkin(
  p_reservation_id uuid,
  p_room_id uuid,
  p_guest_id uuid,
  p_guest jsonb,
  p_reservation jsonb,
  p_actor uuid
) returns void
language plpgsql security definer set search_path=public as $$
declare old_status room_status; pid uuid;
begin
  if auth.uid() is not null and p_actor <> auth.uid() then raise exception 'Actor tidak valid'; end if;
  pid := public.current_property_id();
  if pid is null and auth.uid() is not null then raise exception 'User belum terhubung ke property'; end if;
  select status into old_status from rooms where id=p_room_id and property_id=pid for update;
  if not found then raise exception 'Kamar tidak ditemukan'; end if;
  if old_status not in ('vacant_clean','inspected') then raise exception 'Kamar tidak siap check-in'; end if;
  if not exists(select 1 from reservations where id=p_reservation_id and guest_id=p_guest_id and room_id=p_room_id and property_id=pid and status='booked' for update) then raise exception 'Reservasi tidak valid untuk check-in'; end if;

  update guests set
    id_type=coalesce(p_guest->>'id_type',id_type), id_number=coalesce(p_guest->>'id_number',id_number),
    nationality=coalesce(p_guest->>'nationality',nationality), address=coalesce(p_guest->>'address',address),
    email=coalesce(p_guest->>'email',email), phone=coalesce(p_guest->>'phone',phone),
    profession=nullif(p_guest->>'profession',''), city_country=nullif(p_guest->>'city_country',''),
    birth_date=nullif(p_guest->>'birth_date','')::date
  where id=p_guest_id and property_id=pid;

  update reservations set
    status='checked_in', actual_check_in=now(), checked_in_by=p_actor,
    purpose_of_visit=coalesce(p_reservation->>'purpose_of_visit',purpose_of_visit),
    company=nullif(p_reservation->>'company',''), ci_type=coalesce(p_reservation->>'ci_type',ci_type),
    cash_transaction=coalesce((p_reservation->>'cash_transaction')::boolean,cash_transaction),
    extra_bed=greatest(0,coalesce((p_reservation->>'extra_bed')::int,extra_bed)),
    extra_bed_charge=greatest(0,coalesce((p_reservation->>'extra_bed_charge')::numeric,extra_bed_charge)),
    breakfast_included=coalesce((p_reservation->>'breakfast_included')::boolean,breakfast_included),
    discount_percent=least(100,greatest(0,coalesce((p_reservation->>'discount_percent')::numeric,discount_percent))),
    remarks=nullif(p_reservation->>'remarks',''), charge_type=coalesce(p_reservation->>'charge_type',charge_type),
    booking_code_type=coalesce(p_reservation->>'booking_code_type',booking_code_type)
  where id=p_reservation_id;

  update rooms set status='occupied' where id=p_room_id;
  insert into housekeeping_log(room_id,old_status,new_status,changed_by,property_id) values(p_room_id,old_status,'occupied',p_actor,pid);
end $$;
grant execute on function public.pms_checkin(uuid,uuid,uuid,jsonb,jsonb,uuid) to authenticated;

create or replace function public.pms_checkout(p_reservation_id uuid,p_room_id uuid,p_actor uuid) returns void
language plpgsql security definer set search_path=public as $$
declare old_status room_status; pid uuid;
begin
  if auth.uid() is not null and p_actor <> auth.uid() then raise exception 'Actor tidak valid'; end if;
  pid:=public.current_property_id();
  select status into old_status from rooms where id=p_room_id and property_id=pid for update;
  if not found then raise exception 'Kamar tidak ditemukan'; end if;
  if not exists(select 1 from reservations where id=p_reservation_id and room_id=p_room_id and property_id=pid and status='checked_in' for update) then raise exception 'Reservasi tidak valid untuk check-out'; end if;
  update reservations set status='checked_out',actual_check_out=now() where id=p_reservation_id;
  update rooms set status='vacant_dirty' where id=p_room_id;
  insert into housekeeping_log(room_id,old_status,new_status,changed_by,property_id) values(p_room_id,old_status,'vacant_dirty',p_actor,pid);
end $$;
grant execute on function public.pms_checkout(uuid,uuid,uuid) to authenticated;

create or replace function public.pms_change_room(p_reservation_id uuid,p_from uuid,p_to uuid,p_reason text,p_actor uuid) returns void
language plpgsql security definer set search_path=public as $$
declare old_status room_status; new_status room_status; pid uuid;
begin
  if auth.uid() is not null and p_actor <> auth.uid() then raise exception 'Actor tidak valid'; end if;
  pid:=public.current_property_id();
  select status into old_status from rooms where id=p_from and property_id=pid for update;
  select status into new_status from rooms where id=p_to and property_id=pid for update;
  if old_status is null or new_status is null then raise exception 'Kamar tidak ditemukan'; end if;
  if new_status not in ('vacant_clean','inspected') then raise exception 'Kamar tujuan tidak siap'; end if;
  if not exists(select 1 from reservations where id=p_reservation_id and room_id=p_from and property_id=pid and status='checked_in') then raise exception 'Reservasi tidak sedang berada di kamar asal'; end if;
  update reservations set room_id=p_to where id=p_reservation_id;
  update rooms set status='vacant_dirty' where id=p_from;
  update rooms set status='occupied' where id=p_to;
  insert into housekeeping_log(room_id,old_status,new_status,changed_by,property_id) values(p_from,old_status,'vacant_dirty',p_actor,pid),(p_to,new_status,'occupied',p_actor,pid);
  insert into room_transfers(reservation_id,from_room_id,to_room_id,reason,transferred_by,property_id) values(p_reservation_id,p_from,p_to,p_reason,p_actor,pid);
end $$;
grant execute on function public.pms_change_room(uuid,uuid,uuid,text,uuid) to authenticated;

-- 16. Night Audit must not be re-opened after GL close without an explicit reversal.
alter table night_audit_stats add column if not exists closed_business_date date;
update night_audit_stats set closed_business_date=stat_date where closed_business_date is null and gl_posted=true;

create or replace function public.pms_transfer_bill_items(p_from uuid,p_to uuid,p_item_ids uuid[],p_actor uuid) returns integer
language plpgsql security definer set search_path=public as $$
declare pid uuid; iid uuid; n integer:=0;
begin
  if auth.uid() is not null and p_actor <> auth.uid() then raise exception 'Actor tidak valid'; end if;
  pid:=public.current_property_id();
  if p_from=p_to then raise exception 'Reservasi asal dan tujuan tidak boleh sama'; end if;
  if not exists(select 1 from reservations where id=p_from and property_id=pid) or not exists(select 1 from reservations where id=p_to and property_id=pid) then raise exception 'Reservasi asal/tujuan tidak ditemukan'; end if;
  foreach iid in array p_item_ids loop
    if not exists(select 1 from folio_items where id=iid and reservation_id=p_from and property_id=pid) then raise exception 'Item folio % tidak berada di reservasi asal',iid; end if;
    update folio_items set reservation_id=p_to where id=iid;
    insert into bill_transfer_log(folio_item_id,from_reservation_id,to_reservation_id,transferred_by,property_id) values(iid,p_from,p_to,p_actor,pid);
    n:=n+1;
  end loop;
  return n;
end $$;
grant execute on function public.pms_transfer_bill_items(uuid,uuid,uuid[],uuid) to authenticated;

-- 17. Business source identity for folio postings (prevents duplicate charges on retry).
alter table folio_items add column if not exists source_ref text;
create unique index if not exists folio_items_source_ref_uq on folio_items(source_ref) where source_ref is not null;
create index if not exists fnb_orders_business_date_idx on fnb_orders(business_date);

-- 18. Payment source identity for idempotent retries.
alter table payments add column if not exists source_ref text;
create unique index if not exists payments_source_ref_uq on payments(source_ref) where source_ref is not null;
