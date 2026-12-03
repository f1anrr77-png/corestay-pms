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
