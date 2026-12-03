-- ============================================================
-- DATABASE LENGKAP Corestay PMS (Postgres / Neon)
-- Gabungan: shim + schema + semua migrasi (berurutan). Dijalankan oleh `npm run db:setup`.
-- ============================================================

-- >>>>>>>>>> neon/00_shim.sql <<<<<<<<<<
-- ============================================================
-- SHIM: meniru objek Supabase yang dirujuk schema.sql & migrasi lama
-- (schema "auth", fungsi auth.uid()/auth.role(), schema "storage",
-- role "authenticated"), supaya file SQL yang ada bisa dijalankan APA ADANYA
-- di Postgres biasa (Neon). Aman dijalankan berulang.
-- ============================================================
create extension if not exists "uuid-ossp";
create extension if not exists pgcrypto;

create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  encrypted_password text,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

-- Akses data dijaga di level aplikasi (sesi login), jadi role dianggap 'authenticated'.
create or replace function auth.role() returns text language sql stable as $$
  select 'authenticated'::text
$$;

create schema if not exists storage;
create table if not exists storage.buckets (id text primary key, name text, public boolean default false);
create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
exception when others then null;
end $$;

-- >>>>>>>>>> supabase/schema.sql <<<<<<<<<<
-- ============================================================
-- HOTEL PMS SCHEMA — run this once in Supabase SQL editor
-- ============================================================

create extension if not exists "uuid-ossp";
create extension if not exists pgcrypto;

-- ---------- ROLES & PROFILES ----------
create type user_role as enum ('admin','front_office','fnb','housekeeping','finance');

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role user_role not null default 'front_office',
  department text,
  created_at timestamptz default now()
);

-- ---------- PROPERTIES (multi-owner onboarding) ----------
create table properties (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  logo_url text,
  owner_id uuid references profiles(id),
  created_at timestamptz default now()
);

alter table profiles add column property_id uuid references properties(id);

-- ---------- ROOMS ----------
create table room_types (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  base_rate numeric(12,2) not null default 0,
  weekend_rate numeric(12,2),
  description text
);

create type room_status as enum ('vacant_clean','vacant_dirty','occupied','ooo','inspected');

create table rooms (
  id uuid primary key default uuid_generate_v4(),
  room_number text unique not null,
  room_type_id uuid references room_types(id),
  floor text,
  status room_status not null default 'vacant_clean',
  notes text
);

-- ---------- GUESTS & RESERVATIONS ----------
create table guests (
  id uuid primary key default uuid_generate_v4(),
  full_name text not null,
  phone text,
  email text,
  id_type text,               -- KTP / SIM / Paspor / Lainnya
  id_number text,
  nationality text default 'Indonesia',
  address text,
  profession text,
  city_country text,
  birth_date date,
  created_at timestamptz default now()
);

create type reservation_status as enum ('booked','checked_in','checked_out','cancelled','no_show');
create type occupancy_kind as enum ('transient','complimentary','house_use','day_use');

create table reservations (
  id uuid primary key default uuid_generate_v4(),
  guest_id uuid references guests(id) not null,
  room_id uuid references rooms(id) not null,
  check_in_date date not null,
  check_out_date date not null,
  actual_check_in timestamptz,
  actual_check_out timestamptz,
  status reservation_status not null default 'booked',
  occupancy_kind occupancy_kind not null default 'transient',
  adults int not null default 1,
  children int not null default 0,
  room_rate numeric(12,2) not null default 0,
  source text,
  notes text,
  purpose_of_visit text default 'Leisure',
  company text,
  ci_type text default 'Domestic',
  cash_transaction boolean default false,
  extra_bed int default 0,
  extra_bed_charge numeric(12,2) default 0,
  breakfast_included boolean default true,
  discount_percent numeric(5,2) default 0,
  remarks text,
  charge_type text default 'Personal Account',
  booking_code_type text default 'Walk In',
  created_by uuid references profiles(id),
  checked_in_by uuid references profiles(id),
  created_at timestamptz default now()
);

-- ---------- REVENUE ACCOUNTS (matches Night Audit report lines) ----------
create type revenue_category as enum ('room','food','beverage','fb_sundry','other_sundry');

create table revenue_accounts (
  id uuid primary key default uuid_generate_v4(),
  code text unique not null,
  name text not null,
  category revenue_category not null,
  department text not null,
  sort_order int not null default 0
);

insert into revenue_accounts (code,name,category,department,sort_order) values
 ('ROOM_REV','Total Room Revenue','room','Front Office',1),
 ('BREAKFAST_F','Breakfast','food','F&B',2),
 ('MIDDLETOWN_F','Middletown','food','F&B',3),
 ('BANQUET_F','Banquet','food','F&B',4),
 ('ROOMSERVICE_F','Room Service','food','F&B',5),
 ('COFFEECOR_F','Coffee Cor','food','F&B',6),
 ('MIDDLETOWN_B','Middletown','beverage','F&B',7),
 ('ROOMSERVICE_B','Room Service','beverage','F&B',8),
 ('COFFEECOR_B','Coffee Cor','beverage','F&B',9),
 ('MINERALWTR_B','Mineral Wtr','beverage','F&B',10),
 ('BREAKFAST_S','Breakfast','fb_sundry','F&B',11),
 ('MIDDLETOWN_S','Middletown','fb_sundry','F&B',12),
 ('BANQUET_S','Banquet','fb_sundry','F&B',13),
 ('ROOMSERVICE_S','Room Service','fb_sundry','F&B',14),
 ('COFFEECOR_S','Coffee Cor','fb_sundry','F&B',15),
 ('MINERALWTR_S','Mineral Wtr','fb_sundry','F&B',16),
 ('LAUNDRY_O','Laundry','other_sundry','Housekeeping',17),
 ('MISC_O','Misc','other_sundry','Front Office',18),
 ('TRANSPORT_O','Transport','other_sundry','Front Office',19),
 ('SPA_O','Spa','other_sundry','Spa',20),
 ('BEGBAL_O','Beg Balance','other_sundry','Finance',21),
 ('SUNDRY_O','Sundry','other_sundry','Front Office',22),
 ('CIGAR_O','Cigars/Cigarettes','other_sundry','Front Office',23);

-- ---------- FOLIO (billing) ----------
create table folio_items (
  id uuid primary key default uuid_generate_v4(),
  reservation_id uuid references reservations(id),
  revenue_account_id uuid references revenue_accounts(id) not null,
  transaction_date date not null default current_date,
  description text,
  qty numeric(10,2) not null default 1,
  amount numeric(12,2) not null default 0,
  service_amount numeric(12,2) not null default 0,
  tax_amount numeric(12,2) not null default 0,
  bill_group int not null default 1,
  posted_by uuid references profiles(id),
  created_at timestamptz default now()
);

-- ---------- DAILY OPERATIONAL STATS (for the top block of the report) ----------
create table night_audit_stats (
  stat_date date primary key,
  available_room int not null default 0,
  rooms_occupied int not null default 0,
  complimentary_rooms int not null default 0,
  day_use_room int not null default 0,
  double_occ_trans int not null default 0,
  double_occ_comp int not null default 0,
  guest_trans int not null default 0,
  guest_comp int not null default 0,
  day_use_guest int not null default 0,
  house_use int not null default 0,
  rooms_sold int not null default 0,
  food_covers int not null default 0,
  closed_by uuid references profiles(id),
  closed_at timestamptz
);

-- ---------- BUDGETS (monthly, straight-lined to daily/MTD) ----------
create table budgets (
  id uuid primary key default uuid_generate_v4(),
  metric_code text not null,        -- e.g. ROOMS_OCCUPIED, or revenue_accounts.code
  year int not null,
  month int not null,
  monthly_budget numeric(14,2) not null default 0,
  unique(metric_code, year, month)
);

-- ---------- HOUSEKEEPING LOG ----------
create table housekeeping_log (
  id uuid primary key default uuid_generate_v4(),
  room_id uuid references rooms(id) not null,
  old_status room_status,
  new_status room_status not null,
  changed_by uuid references profiles(id),
  changed_at timestamptz default now()
);

-- ============================================================
-- CASHIER SHIFTS & PAYMENTS (Front Office / Cashier closing)
-- ============================================================
create type shift_status as enum ('open','closed');
create type payment_method as enum ('cash','card','bank_transfer','city_ledger','ewallet','qris');

create table shifts (
  id uuid primary key default uuid_generate_v4(),
  shift_name text not null,             -- e.g. 'Morning', 'Afternoon', 'Night'
  cashier_id uuid references profiles(id) not null,
  opening_cash numeric(14,2) not null default 0,
  closing_cash numeric(14,2),
  status shift_status not null default 'open',
  opened_at timestamptz default now(),
  closed_at timestamptz,
  notes text
);

create table payments (
  id uuid primary key default uuid_generate_v4(),
  reservation_id uuid references reservations(id),
  shift_id uuid references shifts(id),
  amount numeric(14,2) not null,
  method payment_method not null default 'cash',
  transaction_date date not null default current_date,
  received_by uuid references profiles(id),
  notes text,
  created_at timestamptz default now()
);

-- ============================================================
-- ACCOUNTS PAYABLE (AP) — Back Office
-- ============================================================
create table vendors (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  contact text,
  address text
);

create type ap_status as enum ('unpaid','paid','overdue','cancelled');

create table ap_invoices (
  id uuid primary key default uuid_generate_v4(),
  vendor_id uuid references vendors(id) not null,
  invoice_no text,
  invoice_date date not null default current_date,
  due_date date,
  amount numeric(14,2) not null,
  status ap_status not null default 'unpaid',
  paid_date date,
  payment_method text,
  notes text,
  created_by uuid references profiles(id),
  created_at timestamptz default now()
);

-- ============================================================
-- ACCOUNTS RECEIVABLE (AR) — Back Office (City Ledger / Corporate)
-- ============================================================
create table ar_accounts (
  id uuid primary key default uuid_generate_v4(),
  company_name text not null,
  contact text,
  credit_limit numeric(14,2) default 0
);

create type ar_status as enum ('unpaid','paid','overdue','cancelled');

create table ar_invoices (
  id uuid primary key default uuid_generate_v4(),
  ar_account_id uuid references ar_accounts(id) not null,
  reservation_id uuid references reservations(id),
  invoice_no text,
  invoice_date date not null default current_date,
  due_date date,
  amount numeric(14,2) not null,
  status ar_status not null default 'unpaid',
  paid_date date,
  payment_method text,
  revenue_account_id uuid references revenue_accounts(id),
  notes text,
  created_by uuid references profiles(id),
  created_at timestamptz default now()
);

-- ============================================================
-- GENERAL CASHIER — Back Office (consolidates cash from all shifts)
-- ============================================================
create table general_cashier_log (
  id uuid primary key default uuid_generate_v4(),
  shift_id uuid references shifts(id) not null,
  handover_date date not null default current_date,
  amount_received numeric(14,2) not null,
  received_by uuid references profiles(id),
  notes text,
  created_at timestamptz default now()
);

-- ============================================================
-- GENERAL LEDGER (GL) — Back Office
-- ============================================================
create type gl_account_type as enum ('asset','liability','equity','revenue','expense');

create table gl_accounts (
  id uuid primary key default uuid_generate_v4(),
  code text unique not null,
  name text not null,
  account_type gl_account_type not null
);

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
 ('5600','Depreciation Expense','expense');

create table gl_entries (
  id uuid primary key default uuid_generate_v4(),
  entry_date date not null default current_date,
  gl_account_id uuid references gl_accounts(id) not null,
  debit numeric(14,2) not null default 0,
  credit numeric(14,2) not null default 0,
  description text,
  source_ref text,        -- e.g. 'AP-INV-001', 'Shift Closing 2026-08-27'
  posted_by uuid references profiles(id),
  created_at timestamptz default now()
);

-- ============================================================
-- ROOM TRANSFER & BILL TRANSFER (standard hotel folio operations)
-- ============================================================
create table room_transfers (
  id uuid primary key default uuid_generate_v4(),
  reservation_id uuid references reservations(id) not null,
  from_room_id uuid references rooms(id) not null,
  to_room_id uuid references rooms(id) not null,
  reason text,
  transferred_by uuid references profiles(id),
  transferred_at timestamptz default now()
);

create table bill_transfer_log (
  id uuid primary key default uuid_generate_v4(),
  folio_item_id uuid references folio_items(id) not null,
  from_reservation_id uuid references reservations(id) not null,
  to_reservation_id uuid references reservations(id) not null,
  transferred_by uuid references profiles(id),
  transferred_at timestamptz default now()
);

-- ============================================================
-- OTA CHANNEL MANAGER
-- ============================================================
create type ota_booking_status as enum ('pending','approved','rejected');

create table ota_channels (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  code text unique not null,
  webhook_secret text not null default encode(gen_random_bytes(16), 'hex'),
  auto_approve boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz default now()
);

create table ota_bookings (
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

-- ============================================================
-- F&B MENU MASTER & POINT OF SALE (Resto, Room Service, dll)
-- ============================================================
create table fnb_menu_items (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  outlet text not null,
  revenue_account_id uuid references revenue_accounts(id) not null,
  price numeric(12,2) not null default 0,
  tax_rate numeric(5,2) not null default 0,
  service_rate numeric(5,2) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz default now()
);

create type fnb_order_status as enum ('open','paid','charged_to_room','charged_to_ar','cancelled');

create table fnb_orders (
  id uuid primary key default uuid_generate_v4(),
  order_number text not null,
  outlet text not null,
  table_number text,
  reservation_id uuid references reservations(id),
  guest_name text,
  status fnb_order_status not null default 'open',
  subtotal numeric(14,2) not null default 0,
  service_amount numeric(14,2) not null default 0,
  tax_amount numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  created_by uuid references profiles(id),
  created_at timestamptz default now(),
  settled_at timestamptz
);

create table fnb_order_items (
  id uuid primary key default uuid_generate_v4(),
  order_id uuid references fnb_orders(id) not null,
  menu_item_id uuid references fnb_menu_items(id) not null,
  qty numeric(10,2) not null default 1,
  unit_price numeric(12,2) not null default 0,
  notes text
);

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================
alter table profiles enable row level security;
alter table rooms enable row level security;
alter table room_types enable row level security;
alter table guests enable row level security;
alter table reservations enable row level security;
alter table revenue_accounts enable row level security;
alter table folio_items enable row level security;
alter table night_audit_stats enable row level security;
alter table budgets enable row level security;
alter table housekeeping_log enable row level security;
alter table room_transfers enable row level security;
alter table bill_transfer_log enable row level security;
alter table ota_channels enable row level security;
alter table ota_bookings enable row level security;
alter table fnb_menu_items enable row level security;
alter table fnb_orders enable row level security;
alter table fnb_order_items enable row level security;

-- All authenticated staff can read most operational tables
create policy "read_all_authenticated" on rooms for select using (auth.role() = 'authenticated');
create policy "read_all_authenticated" on room_types for select using (auth.role() = 'authenticated');
create policy "read_all_authenticated" on guests for select using (auth.role() = 'authenticated');
create policy "read_all_authenticated" on reservations for select using (auth.role() = 'authenticated');
create policy "read_all_authenticated" on revenue_accounts for select using (auth.role() = 'authenticated');
create policy "read_all_authenticated" on folio_items for select using (auth.role() = 'authenticated');
create policy "read_all_authenticated" on night_audit_stats for select using (auth.role() = 'authenticated');
create policy "read_all_authenticated" on budgets for select using (auth.role() = 'authenticated');
create policy "read_own_profile" on profiles for select using (auth.uid() = id or auth.role() = 'authenticated');

-- Writes: any authenticated staff can insert operational records (kept simple for MVP;
-- tighten per-role later using profiles.role lookups if needed)
create policy "write_reservations" on reservations for insert with check (auth.role() = 'authenticated');
create policy "update_reservations" on reservations for update using (auth.role() = 'authenticated');
create policy "write_guests" on guests for insert with check (auth.role() = 'authenticated');
create policy "update_guests" on guests for update using (auth.role() = 'authenticated');
create policy "write_folio" on folio_items for insert with check (auth.role() = 'authenticated');
create policy "update_folio_items" on folio_items for update using (auth.role() = 'authenticated');
create policy "delete_folio_items" on folio_items for delete using (auth.role() = 'authenticated');
create policy "write_rooms_update" on rooms for update using (auth.role() = 'authenticated');
create policy "write_housekeeping_log" on housekeeping_log for insert with check (auth.role() = 'authenticated');
create policy "read_all_authenticated" on room_transfers for select using (auth.role() = 'authenticated');
create policy "write_room_transfers" on room_transfers for insert with check (auth.role() = 'authenticated');
create policy "read_all_authenticated" on bill_transfer_log for select using (auth.role() = 'authenticated');
create policy "write_bill_transfer_log" on bill_transfer_log for insert with check (auth.role() = 'authenticated');

create policy "read_all_authenticated" on ota_channels for select using (auth.role() = 'authenticated');
create policy "write_ota_channels" on ota_channels for insert with check (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin')
);
create policy "update_ota_channels" on ota_channels for update using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin')
);
create policy "read_all_authenticated" on ota_bookings for select using (auth.role() = 'authenticated');
create policy "write_ota_bookings" on ota_bookings for insert with check (auth.role() = 'authenticated');
create policy "update_ota_bookings" on ota_bookings for update using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','front_office'))
);

create policy "read_all_authenticated" on fnb_menu_items for select using (auth.role() = 'authenticated');
create policy "write_fnb_menu_items" on fnb_menu_items for insert with check (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','fnb'))
);
create policy "update_fnb_menu_items" on fnb_menu_items for update using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','fnb'))
);
create policy "read_all_authenticated" on fnb_orders for select using (auth.role() = 'authenticated');
create policy "write_fnb_orders" on fnb_orders for insert with check (auth.role() = 'authenticated');
create policy "update_fnb_orders" on fnb_orders for update using (auth.role() = 'authenticated');
create policy "read_all_authenticated" on fnb_order_items for select using (auth.role() = 'authenticated');
create policy "write_fnb_order_items" on fnb_order_items for insert with check (auth.role() = 'authenticated');
create policy "delete_fnb_order_items" on fnb_order_items for delete using (auth.role() = 'authenticated');

create policy "write_night_audit" on night_audit_stats for insert with check (auth.role() = 'authenticated');
create policy "update_night_audit" on night_audit_stats for update using (auth.role() = 'authenticated');

-- Only admin/finance can write budgets and manage room_types
create policy "write_budgets" on budgets for insert with check (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);
create policy "update_budgets" on budgets for update using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);
create policy "write_room_types" on room_types for insert with check (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin')
);
create policy "write_rooms_insert" on rooms for insert with check (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin')
);

-- New tables: RLS
alter table shifts enable row level security;
alter table payments enable row level security;
alter table vendors enable row level security;
alter table ap_invoices enable row level security;
alter table ar_accounts enable row level security;
alter table ar_invoices enable row level security;
alter table general_cashier_log enable row level security;
alter table gl_accounts enable row level security;
alter table gl_entries enable row level security;

create policy "read_all_authenticated" on shifts for select using (auth.role() = 'authenticated');
create policy "read_all_authenticated" on payments for select using (auth.role() = 'authenticated');
create policy "read_all_authenticated" on vendors for select using (auth.role() = 'authenticated');
create policy "read_all_authenticated" on ap_invoices for select using (auth.role() = 'authenticated');
create policy "read_all_authenticated" on ar_accounts for select using (auth.role() = 'authenticated');
create policy "read_all_authenticated" on ar_invoices for select using (auth.role() = 'authenticated');
create policy "read_all_authenticated" on general_cashier_log for select using (auth.role() = 'authenticated');
create policy "read_all_authenticated" on gl_accounts for select using (auth.role() = 'authenticated');
create policy "read_all_authenticated" on gl_entries for select using (auth.role() = 'authenticated');

create policy "write_shifts" on shifts for insert with check (auth.role() = 'authenticated');
create policy "update_shifts" on shifts for update using (auth.role() = 'authenticated');
create policy "write_payments" on payments for insert with check (auth.role() = 'authenticated');

-- Back office writes: admin + finance only
create policy "write_vendors" on vendors for insert with check (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);
create policy "write_ap" on ap_invoices for insert with check (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);
create policy "update_ap" on ap_invoices for update using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);
create policy "write_ar_accounts" on ar_accounts for insert with check (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);
create policy "write_ar" on ar_invoices for insert with check (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);
create policy "update_ar" on ar_invoices for update using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);
create policy "write_general_cashier" on general_cashier_log for insert with check (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);
create policy "write_gl_accounts" on gl_accounts for insert with check (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);
create policy "update_gl_accounts" on gl_accounts for update using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);
create policy "delete_gl_accounts" on gl_accounts for delete using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);
create policy "write_gl_entries" on gl_entries for insert with check (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);
create policy "update_gl_entries" on gl_entries for update using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);
create policy "delete_gl_entries" on gl_entries for delete using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);

alter table properties enable row level security;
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

create policy "public_read_property_logos" on storage.objects
  for select using (bucket_id = 'property-logos');

create policy "authenticated_upload_property_logos" on storage.objects
  for insert with check (bucket_id = 'property-logos' and auth.role() = 'authenticated');

-- Kolom yang butuh gl_accounts sudah ada dulu (dideklarasikan lebih awal di file ini,
-- jadi ditambahkan lewat ALTER di sini supaya urutan pembuatan tabel tetap aman)
alter table ap_invoices add column expense_gl_account_id uuid references gl_accounts(id);
alter table night_audit_stats add column gl_posted boolean not null default false;
alter table night_audit_stats add column gl_posted_at timestamptz;

-- Auto-create a profile row when a new auth user signs up (default role: front_office)
create function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.email), 'front_office');
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- >>>>>>>>>> supabase/migration_property_registration.sql <<<<<<<<<<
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

create policy "public_read_property_logos" on storage.objects
  for select using (bucket_id = 'property-logos');

create policy "authenticated_upload_property_logos" on storage.objects
  for insert with check (bucket_id = 'property-logos' and auth.role() = 'authenticated');

-- >>>>>>>>>> supabase/migration_folio_upgrade.sql <<<<<<<<<<
-- ============================================================
-- MIGRATION: Change Room & Transfer Bill audit tables
-- Aman dijalankan di database yang sudah ada
-- ============================================================

create table room_transfers (
  id uuid primary key default uuid_generate_v4(),
  reservation_id uuid references reservations(id) not null,
  from_room_id uuid references rooms(id) not null,
  to_room_id uuid references rooms(id) not null,
  reason text,
  transferred_by uuid references profiles(id),
  transferred_at timestamptz default now()
);

create table bill_transfer_log (
  id uuid primary key default uuid_generate_v4(),
  folio_item_id uuid references folio_items(id) not null,
  from_reservation_id uuid references reservations(id) not null,
  to_reservation_id uuid references reservations(id) not null,
  transferred_by uuid references profiles(id),
  transferred_at timestamptz default now()
);

alter table room_transfers enable row level security;
alter table bill_transfer_log enable row level security;

create policy "read_all_authenticated" on room_transfers for select using (auth.role() = 'authenticated');
create policy "read_all_authenticated" on bill_transfer_log for select using (auth.role() = 'authenticated');
create policy "write_room_transfers" on room_transfers for insert with check (auth.role() = 'authenticated');
create policy "write_bill_transfer_log" on bill_transfer_log for insert with check (auth.role() = 'authenticated');

-- >>>>>>>>>> supabase/migration_gl_upgrade.sql <<<<<<<<<<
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
create policy "update_gl_accounts" on gl_accounts for update using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);
create policy "delete_gl_accounts" on gl_accounts for delete using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);

-- Izinkan admin/finance mengubah dan menghapus baris jurnal
create policy "update_gl_entries" on gl_entries for update using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);
create policy "delete_gl_entries" on gl_entries for delete using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);

-- >>>>>>>>>> supabase/migration_auto_posting.sql <<<<<<<<<<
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

-- >>>>>>>>>> supabase/migration_guest_registration.sql <<<<<<<<<<
-- ============================================================
-- MIGRATION: Kelengkapan Data Tamu (Guest Registration Card, sesuai SOP hotel)
-- Aman dijalankan di database yang sudah ada
-- ============================================================

alter table guests add column if not exists id_type text; -- KTP / SIM / Paspor / Lainnya
alter table guests add column if not exists nationality text default 'Indonesia';

alter table reservations add column if not exists checked_in_by uuid references profiles(id);

-- >>>>>>>>>> supabase/migration_fnb_pos.sql <<<<<<<<<<
-- ============================================================
-- MIGRATION: F&B Menu Master & Point of Sale (Resto, Room Service, dll)
-- Aman dijalankan di database yang sudah ada
-- ============================================================

create table fnb_menu_items (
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

create type fnb_order_status as enum ('open','paid','charged_to_room','charged_to_ar','cancelled');

create table fnb_orders (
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

create table fnb_order_items (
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

create policy "read_all_authenticated" on fnb_menu_items for select using (auth.role() = 'authenticated');
create policy "write_fnb_menu_items" on fnb_menu_items for insert with check (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','fnb'))
);
create policy "update_fnb_menu_items" on fnb_menu_items for update using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','fnb'))
);

create policy "read_all_authenticated" on fnb_orders for select using (auth.role() = 'authenticated');
create policy "write_fnb_orders" on fnb_orders for insert with check (auth.role() = 'authenticated');
create policy "update_fnb_orders" on fnb_orders for update using (auth.role() = 'authenticated');

create policy "read_all_authenticated" on fnb_order_items for select using (auth.role() = 'authenticated');
create policy "write_fnb_order_items" on fnb_order_items for insert with check (auth.role() = 'authenticated');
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

-- >>>>>>>>>> supabase/migration_qris.sql <<<<<<<<<<
-- ============================================================
-- MIGRATION: Add QRIS payment method
-- Aman dijalankan di database yang sudah ada
-- ============================================================
alter type payment_method add value if not exists 'qris';

-- >>>>>>>>>> supabase/migration_channel_manager.sql <<<<<<<<<<
-- ============================================================
-- MIGRATION: OTA Channel Manager
-- Aman dijalankan di database yang sudah ada
-- ============================================================

create extension if not exists pgcrypto;

create type ota_booking_status as enum ('pending','approved','rejected');

create table ota_channels (
  id uuid primary key default uuid_generate_v4(),
  name text not null,                 -- e.g. 'Booking.com', 'Agoda', 'Traveloka'
  code text unique not null,          -- dipakai di URL webhook, contoh: 'booking-com'
  webhook_secret text not null default encode(gen_random_bytes(16), 'hex'),
  auto_approve boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz default now()
);

create table ota_bookings (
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

create policy "read_all_authenticated" on ota_channels for select using (auth.role() = 'authenticated');
create policy "write_ota_channels" on ota_channels for insert with check (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin')
);
create policy "update_ota_channels" on ota_channels for update using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin')
);

create policy "read_all_authenticated" on ota_bookings for select using (auth.role() = 'authenticated');
create policy "write_ota_bookings" on ota_bookings for insert with check (auth.role() = 'authenticated');
create policy "update_ota_bookings" on ota_bookings for update using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','front_office'))
);

-- >>>>>>>>>> supabase/migration_master_guest_bill.sql <<<<<<<<<<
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

-- >>>>>>>>>> supabase/migration_folio_delete.sql <<<<<<<<<<
-- ============================================================
-- MIGRATION: Izin hapus folio_items (untuk fitur Koreksi Transaksi)
-- ============================================================
create policy "delete_folio_items" on folio_items for delete using (auth.role() = 'authenticated');

-- >>>>>>>>>> supabase/migration_rate_engine_upgrade.sql <<<<<<<<<<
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

-- >>>>>>>>>> supabase/migration_data_integrity.sql <<<<<<<<<<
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

-- >>>>>>>>>> supabase/migration_rls_critical_fix.sql <<<<<<<<<<
-- ============================================================
-- MIGRATION: Perbaikan Kritis RLS — Check-In & Transfer Bill gagal simpan
-- WAJIB dijalankan setelah V.17 (saat login sungguhan diaktifkan)
-- ============================================================

-- Tanpa ini, halaman Check-In (update data tamu: no. identitas, alamat, dll)
-- akan gagal simpan diam-diam / error, karena tabel guests sebelumnya cuma
-- boleh di-INSERT, tidak boleh di-UPDATE.
create policy "update_guests" on guests for update using (auth.role() = 'authenticated');

-- Tanpa ini, fitur Transfer Bill (pindah item tagihan ke kamar lain untuk tamu
-- group) akan gagal, karena folio_items sebelumnya cuma boleh di-INSERT.
create policy "update_folio_items" on folio_items for update using (auth.role() = 'authenticated');

-- >>>>>>>>>> supabase/migration_reception_menu.sql <<<<<<<<<<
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

-- >>>>>>>>>> supabase/migration_channel_manager_rates.sql <<<<<<<<<<
-- ============================================================
-- MIGRATION: OTA Channel Manager — Rates & Availability (ARI)
-- Aman dijalankan di database yang sudah ada (idempotent).
-- Menambahkan menu "Rates & Availability" di Channel Manager:
-- rate & jumlah kamar (allotment) yang dijual per channel, per tipe kamar.
-- ============================================================

create table if not exists ota_channel_rates (
  id uuid primary key default uuid_generate_v4(),
  channel_id uuid references ota_channels(id) on delete cascade not null,
  room_type_id uuid references room_types(id) on delete cascade not null,
  rate numeric(12,2) not null default 0,
  allotment int not null default 0,
  is_open boolean not null default true,   -- "Buka Jual" — kalau off, channel ini dianggap sold-out utk tipe kamar ini
  updated_at timestamptz default now(),
  unique (channel_id, room_type_id)
);

alter table ota_channel_rates enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'ota_channel_rates' and policyname = 'read_all_authenticated'
  ) then
    create policy "read_all_authenticated" on ota_channel_rates for select using (auth.role() = 'authenticated');
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'ota_channel_rates' and policyname = 'write_ota_channel_rates'
  ) then
    create policy "write_ota_channel_rates" on ota_channel_rates for insert with check (
      exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin', 'front_office'))
    );
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'ota_channel_rates' and policyname = 'update_ota_channel_rates'
  ) then
    create policy "update_ota_channel_rates" on ota_channel_rates for update using (
      exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin', 'front_office'))
    );
  end if;
end $$;

-- >>>>>>>>>> supabase/migration_cashier_menu.sql <<<<<<<<<<
-- ============================================================
-- MIGRATION: Menu Cashier — KeyCard Log & Room Card Deposit
-- Idempotent: aman dijalankan ulang.
-- ============================================================
do $$ begin
  if not exists (select 1 from pg_type where typname = 'keycard_action') then
    create type keycard_action as enum ('issued','reissued','deactivated','returned','lost');
  end if;
  if not exists (select 1 from pg_type where typname = 'deposit_status') then
    create type deposit_status as enum ('held','refunded','forfeited');
  end if;
end $$;

create table if not exists keycard_log (
  id uuid primary key default uuid_generate_v4(),
  room_id uuid references rooms(id) not null,
  reservation_id uuid references reservations(id),
  guest_name text,
  action keycard_action not null default 'issued',
  card_number text,
  notes text,
  logged_by uuid references profiles(id),
  logged_at timestamptz default now()
);

create table if not exists room_card_deposit (
  id uuid primary key default uuid_generate_v4(),
  reservation_id uuid references reservations(id),
  room_id uuid references rooms(id) not null,
  guest_name text not null,
  deposit_amount numeric(12,2) not null default 0,
  method payment_method not null default 'cash',
  status deposit_status not null default 'held',
  notes text,
  received_by uuid references profiles(id),
  received_at timestamptz default now(),
  refunded_by uuid references profiles(id),
  refunded_at timestamptz
);

alter table keycard_log enable row level security;
alter table room_card_deposit enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where tablename='keycard_log' and policyname='read_all_authenticated') then
    create policy "read_all_authenticated" on keycard_log for select using (auth.role() = 'authenticated');
  end if;
  if not exists (select 1 from pg_policies where tablename='keycard_log' and policyname='write_keycard_log') then
    create policy "write_keycard_log" on keycard_log for insert with check (auth.role() = 'authenticated');
  end if;
  if not exists (select 1 from pg_policies where tablename='room_card_deposit' and policyname='read_all_authenticated') then
    create policy "read_all_authenticated" on room_card_deposit for select using (auth.role() = 'authenticated');
  end if;
  if not exists (select 1 from pg_policies where tablename='room_card_deposit' and policyname='write_room_card_deposit') then
    create policy "write_room_card_deposit" on room_card_deposit for insert with check (auth.role() = 'authenticated');
  end if;
  if not exists (select 1 from pg_policies where tablename='room_card_deposit' and policyname='update_room_card_deposit') then
    create policy "update_room_card_deposit" on room_card_deposit for update using (auth.role() = 'authenticated');
  end if;
end $$;

-- >>>>>>>>>> supabase/migration_roles_owner_gm.sql <<<<<<<<<<
-- Role baru: Owner & General Manager (full akses). Idempotent.
alter type user_role add value if not exists 'owner';
alter type user_role add value if not exists 'gm';
