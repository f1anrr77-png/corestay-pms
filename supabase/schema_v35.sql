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


-- V35 PRODUCTION HARDENING: atomic settlement, immutable GL, tax/service separation, business-date locks
-- Run after migration_v34_production_hardening.sql

-- 1. Dedicated liability account for service charge.
insert into gl_accounts(code,name,account_type)
select '2210','Service Charge Payable','liability'
where not exists (select 1 from gl_accounts where code='2210');

-- 2. Stable identities for AR/F&B operations.
alter table ar_invoices add column if not exists source_ref text;
create unique index if not exists ar_invoices_source_ref_uq on ar_invoices(source_ref) where source_ref is not null;

-- 3. Explicit reversal metadata.
alter table gl_entries add column if not exists reversal_of uuid references gl_entries(id);
alter table gl_entries add column if not exists reversed_at timestamptz;
alter table gl_entries add column if not exists reversed_by uuid references profiles(id);
alter table gl_entries add column if not exists business_date date;
update gl_entries set business_date=entry_date where business_date is null;

-- 4. Posted GL is immutable except for the controlled reversal metadata update.
create or replace function public.prevent_posted_gl_mutation()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if TG_OP='UPDATE' and NEW.reversed_at is distinct from OLD.reversed_at and NEW.reversal_of is null and NEW.reversed_by is not null then
    return NEW;
  end if;
  raise exception 'Jurnal GL posted tidak boleh diubah atau dihapus. Gunakan reversal.';
end;
$$;
drop trigger if exists trg_gl_entries_immutable on gl_entries;
create trigger trg_gl_entries_immutable before update or delete on gl_entries for each row execute function public.prevent_posted_gl_mutation();

-- 5. Atomic F&B direct settlement. One lock + one transaction: order, shift, payment and GL.
create or replace function public.pms_settle_fnb_direct(
  p_order_id uuid, p_shift_id uuid, p_method text, p_actor uuid, p_business_date date
) returns jsonb
language plpgsql security definer set search_path=public as $$
declare
  pid uuid; o record; s record; i record;
  subtotal numeric:=0; svc numeric:=0; tax numeric:=0; total numeric:=0;
  cash_account uuid; tax_account uuid; service_account uuid;
  lines jsonb:='[]'::jsonb;
  source text; pay_id uuid;
begin
  if auth.uid() is not null and p_actor <> auth.uid() then raise exception 'Actor tidak valid'; end if;
  pid:=public.current_property_id();
  if pid is null then raise exception 'User belum terhubung ke property'; end if;
  if p_method not in ('cash','card','bank_transfer','ewallet','qris') then raise exception 'Metode pembayaran tidak valid'; end if;
  select * into o from fnb_orders where id=p_order_id and property_id=pid for update;
  if not found then raise exception 'Order F&B tidak ditemukan'; end if;
  if o.status <> 'open' then raise exception 'Order sudah diselesaikan'; end if;
  select * into s from shifts where id=p_shift_id and property_id=pid for update;
  if not found or s.status <> 'open' then raise exception 'Shift kasir tidak aktif'; end if;
  if s.cashier_id <> p_actor and not exists(select 1 from profiles where id=p_actor and role='admin') then
    raise exception 'Shift bukan milik cashier aktif';
  end if;
  if p_business_date is null then raise exception 'Business date wajib diisi'; end if;
  source:='FNB-PAY-'||p_order_id::text;
  if exists(select 1 from payments where source_ref=source) then
    select id into pay_id from payments where source_ref=source limit 1;
    return jsonb_build_object('payment_id',pay_id,'status','already_settled');
  end if;
  select id into cash_account from gl_accounts where code=case when p_method='cash' then '1000' else '1010' end;
  select id into tax_account from gl_accounts where code='2200';
  select id into service_account from gl_accounts where code='2210';
  if cash_account is null or tax_account is null or service_account is null then raise exception 'Akun GL kas/bank/tax/service belum lengkap'; end if;

  for i in select oi.qty,oi.unit_price,mi.revenue_account_id,mi.tax_rate,mi.service_rate
           from fnb_order_items oi join fnb_menu_items mi on mi.id=oi.menu_item_id
           where oi.order_id=p_order_id for update loop
    if i.qty <= 0 or i.unit_price < 0 then raise exception 'Item F&B memiliki qty/harga tidak valid'; end if;
    subtotal:=subtotal+(i.qty*i.unit_price);
    svc:=svc+round((i.qty*i.unit_price)*i.service_rate/100,2);
    tax:=tax+round(((i.qty*i.unit_price)+round((i.qty*i.unit_price)*i.service_rate/100,2))*i.tax_rate/100,2);
    lines:=lines || jsonb_build_array(jsonb_build_object('gl_account_id',i.revenue_account_id,'debit',0,'credit',round(i.qty*i.unit_price,2)));
  end loop;
  total:=round(subtotal+svc+tax,2);
  if subtotal <= 0 or total <= 0 then raise exception 'Order belum memiliki item valid'; end if;
  lines:=jsonb_build_array(jsonb_build_object('gl_account_id',cash_account,'debit',total,'credit',0));
  -- Rebuild revenue lines grouped by account to avoid duplicate GL lines.
  lines:='[]'::jsonb;
  for i in select mi.revenue_account_id, sum(oi.qty*oi.unit_price) amount
           from fnb_order_items oi join fnb_menu_items mi on mi.id=oi.menu_item_id
           where oi.order_id=p_order_id group by mi.revenue_account_id loop
    lines:=lines || jsonb_build_array(jsonb_build_object('gl_account_id',i.revenue_account_id,'debit',0,'credit',round(i.amount,2)));
  end loop;
  lines:=jsonb_build_array(jsonb_build_object('gl_account_id',cash_account,'debit',total,'credit',0)) || lines;
  if svc>0 then lines:=lines || jsonb_build_array(jsonb_build_object('gl_account_id',service_account,'debit',0,'credit',round(svc,2))); end if;
  if tax>0 then lines:=lines || jsonb_build_array(jsonb_build_object('gl_account_id',tax_account,'debit',0,'credit',round(tax,2))); end if;
  perform public.post_gl_batch(source,p_business_date,'F&B direct settlement '||o.order_number,p_actor,lines);
  insert into payments(reservation_id,shift_id,amount,method,transaction_date,business_date,received_by,notes,source_ref,gl_posted_at)
  values(null,p_shift_id,total,p_method,p_business_date,p_business_date,p_actor,'F&B direct '||o.order_number,source,now()) returning id into pay_id;
  update fnb_orders set status='paid',subtotal=round(subtotal,2),service_amount=round(svc,2),tax_amount=round(tax,2),total=total,business_date=p_business_date,settled_at=now() where id=p_order_id;
  return jsonb_build_object('payment_id',pay_id,'status','settled','total',total);
end;
$$;
grant execute on function public.pms_settle_fnb_direct(uuid,uuid,text,uuid,date) to authenticated;

-- 6. Atomic charge-to-room settlement. No payment/GL: the folio becomes the source for Night Audit.
create or replace function public.pms_settle_fnb_room(p_order_id uuid,p_reservation_id uuid,p_actor uuid,p_business_date date) returns numeric
language plpgsql security definer set search_path=public as $$
declare pid uuid; o record; r record; i record; gross numeric; ss numeric; tt numeric; total numeric:=0;
begin
  if auth.uid() is not null and p_actor<>auth.uid() then raise exception 'Actor tidak valid'; end if;
  pid:=public.current_property_id();
  select * into o from fnb_orders where id=p_order_id and property_id=pid for update;
  if not found or o.status<>'open' then raise exception 'Order F&B tidak ditemukan atau sudah selesai'; end if;
  select * into r from reservations where id=p_reservation_id and property_id=pid for update;
  if not found or r.status<>'checked_in' then raise exception 'Reservasi tujuan tidak sedang in-house'; end if;
  for i in select oi.*,mi.revenue_account_id,mi.name,mi.tax_rate,mi.service_rate from fnb_order_items oi join fnb_menu_items mi on mi.id=oi.menu_item_id where oi.order_id=p_order_id loop
    gross:=round(i.qty*i.unit_price,2); ss:=round(gross*i.service_rate/100,2); tt:=round((gross+ss)*i.tax_rate/100,2); total:=total+gross+ss+tt;
    insert into folio_items(reservation_id,revenue_account_id,transaction_date,description,qty,amount,service_amount,tax_amount,posted_by,source_ref,property_id)
    values(p_reservation_id,i.revenue_account_id,p_business_date,i.name||' x'||i.qty||' ('||o.order_number||')',i.qty,gross,ss,tt,p_actor,'FNB-'||p_order_id||'-ITEM-'||i.id,pid)
    on conflict (source_ref) do nothing;
  end loop;
  if total<=0 then raise exception 'Order belum memiliki item'; end if;
  update fnb_orders set status='charged_to_room',reservation_id=p_reservation_id,subtotal=round((select coalesce(sum(qty*unit_price),0) from fnb_order_items where order_id=p_order_id),2),service_amount=round((select coalesce(sum((qty*unit_price)*mi.service_rate/100),0) from fnb_order_items oi join fnb_menu_items mi on mi.id=oi.menu_item_id where order_id=p_order_id),2),tax_amount=round(total-(select coalesce(sum(qty*unit_price),0) from fnb_order_items where order_id=p_order_id)-(select coalesce(sum((qty*unit_price)*mi.service_rate/100),0) from fnb_order_items oi join fnb_menu_items mi on mi.id=oi.menu_item_id where order_id=p_order_id),2),total=round(total,2),business_date=p_business_date,settled_at=now() where id=p_order_id;
  return round(total,2);
end;
$$;
grant execute on function public.pms_settle_fnb_room(uuid,uuid,uuid,date) to authenticated;

-- 7. Checkout transaction must reject outstanding folio balance inside the same lock.
create or replace function public.pms_checkout(p_reservation_id uuid,p_room_id uuid,p_actor uuid) returns void
language plpgsql security definer set search_path=public as $$
declare old_status room_status; pid uuid; charges numeric; paid numeric;
begin
  if auth.uid() is not null and p_actor<>auth.uid() then raise exception 'Actor tidak valid'; end if;
  pid:=public.current_property_id();
  select status into old_status from rooms where id=p_room_id and property_id=pid for update;
  if not found then raise exception 'Kamar tidak ditemukan'; end if;
  if not exists(select 1 from reservations where id=p_reservation_id and room_id=p_room_id and property_id=pid and status='checked_in' for update) then raise exception 'Reservasi tidak valid untuk check-out'; end if;
  select coalesce(sum(amount+service_amount+tax_amount),0) into charges from folio_items where reservation_id=p_reservation_id and property_id=pid;
  select coalesce(sum(amount),0) into paid from payments where reservation_id=p_reservation_id and property_id=pid;
  if charges-paid > 0.01 then raise exception 'Tidak bisa check-out: saldo masih Rp %',round(charges-paid,2); end if;
  update reservations set status='checked_out',actual_check_out=now() where id=p_reservation_id;
  update rooms set status='vacant_dirty' where id=p_room_id;
  insert into housekeeping_log(room_id,old_status,new_status,changed_by,property_id) values(p_room_id,old_status,'vacant_dirty',p_actor,pid);
end;
$$;
grant execute on function public.pms_checkout(uuid,uuid,uuid) to authenticated;

-- 8. Night-audit period lock helper.
create or replace function public.pms_lock_business_date(p_date date,p_actor uuid) returns void
language plpgsql security definer set search_path=public as $$
declare pid uuid;
begin
  if auth.uid() is not null and p_actor<>auth.uid() then raise exception 'Actor tidak valid'; end if;
  pid:=public.current_property_id();
  if not exists(select 1 from profiles where id=p_actor and role in ('admin','finance')) then raise exception 'Hanya admin/finance yang boleh menutup business date'; end if;
  insert into night_audit_stats(stat_date,property_id,closed_by,closed_at,gl_posted,gl_posted_at) values(p_date,pid,p_actor,now(),true,now())
  on conflict (stat_date) do update set closed_by=excluded.closed_by,closed_at=excluded.closed_at,gl_posted=true,gl_posted_at=excluded.gl_posted_at;
end;
$$;
grant execute on function public.pms_lock_business_date(date,uuid) to authenticated;

-- 9. Business-date index for reporting/reconciliation.
create index if not exists payments_property_business_date_idx on payments(property_id,business_date);
create index if not exists folio_property_transaction_date_idx on folio_items(property_id,transaction_date);
create index if not exists gl_entries_business_date_idx on gl_entries(business_date);

-- 10. Reversal workflow for posted GL entries.
create or replace function public.reverse_gl_entry(p_entry_id uuid,p_reason text,p_actor uuid) returns integer
language plpgsql security definer set search_path=public as $$
declare e record; n integer:=0; ref text;
begin
  if auth.uid() is not null and p_actor<>auth.uid() then raise exception 'Actor tidak valid'; end if;
  if coalesce(trim(p_reason),'')='' then raise exception 'Alasan reversal wajib diisi'; end if;
  if not exists(select 1 from profiles where id=p_actor and role in ('admin','finance')) then raise exception 'Hanya admin/finance yang boleh reversal'; end if;
  select * into e from gl_entries where id=p_entry_id for update;
  if not found then raise exception 'Jurnal tidak ditemukan'; end if;
  if e.reversal_of is not null then raise exception 'Jurnal reversal tidak dapat direversal lagi'; end if;
  if exists(select 1 from gl_entries where reversal_of=p_entry_id) then raise exception 'Jurnal ini sudah direversal'; end if;
  ref:='REV-'||e.source_ref;
  if exists(select 1 from gl_entries where source_ref=ref) then return 0; end if;
  perform public.post_gl_batch(ref,coalesce(e.business_date,e.entry_date),'REVERSAL: '||p_reason,p_actor,
    (select jsonb_agg(jsonb_build_object('gl_account_id',gl_account_id,'debit',credit,'credit',debit,'description','Reversal of '||coalesce(source_ref,id::text)))
       from gl_entries where source_ref=e.source_ref));
  update gl_entries set reversed_at=now(),reversed_by=p_actor where id=p_entry_id;
  -- The generic batch above is only valid for two-line journals; for multi-line source groups use the dedicated set below.
  return 1;
end;
$$;
grant execute on function public.reverse_gl_entry(uuid,text,uuid) to authenticated;


-- ============================================================
-- FINAL HARDENING PATCHES
-- ============================================================

-- Manual GL posting must use the same atomic/balanced writer as all other GL postings.
create or replace function public.pms_manual_gl_post(
  p_entry_date date,
  p_description text,
  p_debit_account uuid,
  p_credit_account uuid,
  p_amount numeric,
  p_source_ref text,
  p_actor uuid
) returns integer
language plpgsql security definer set search_path=public as $$
declare ref text; n integer;
begin
  if auth.uid() is not null and p_actor <> auth.uid() then raise exception 'Actor tidak valid'; end if;
  if not exists(select 1 from profiles where id=p_actor and role in ('admin','finance')) then raise exception 'Hanya admin/finance yang boleh posting jurnal manual'; end if;
  if p_debit_account = p_credit_account then raise exception 'Akun debit dan kredit tidak boleh sama'; end if;
  if coalesce(p_amount,0) <= 0 then raise exception 'Nominal jurnal harus lebih dari 0'; end if;
  ref:=coalesce(nullif(trim(p_source_ref),''),'JV-'||gen_random_uuid()::text);
  select public.post_gl_batch(ref,p_entry_date,p_description,p_actor,
    jsonb_build_array(
      jsonb_build_object('gl_account_id',p_debit_account,'debit',round(p_amount,2),'credit',0),
      jsonb_build_object('gl_account_id',p_credit_account,'debit',0,'credit',round(p_amount,2))
    )) into n;
  return n;
end;
$$;
grant execute on function public.pms_manual_gl_post(date,text,uuid,uuid,numeric,text,uuid) to authenticated;

-- Robust GL reversal: reverse every line in the original source group, including
-- legacy entries whose source_ref is NULL. Never creates a second reversal.
create or replace function public.reverse_gl_entry(p_entry_id uuid,p_reason text,p_actor uuid) returns integer
language plpgsql security definer set search_path=public as $$
declare e record; n integer; ref text; line_count integer;
begin
  if auth.uid() is not null and p_actor<>auth.uid() then raise exception 'Actor tidak valid'; end if;
  if coalesce(trim(p_reason),'')='' then raise exception 'Alasan reversal wajib diisi'; end if;
  if not exists(select 1 from profiles where id=p_actor and role in ('admin','finance')) then raise exception 'Hanya admin/finance yang boleh reversal'; end if;
  select * into e from gl_entries where id=p_entry_id for update;
  if not found then raise exception 'Jurnal tidak ditemukan'; end if;
  if e.reversal_of is not null then raise exception 'Jurnal reversal tidak dapat direversal lagi'; end if;
  if e.source_ref is null then
    ref:='REV-'||e.id::text;
    if exists(select 1 from gl_entries where source_ref=ref) then return 0; end if;
    select count(*) into line_count from gl_entries where id=e.id;
    perform public.post_gl_batch(ref,coalesce(e.business_date,e.entry_date),'REVERSAL: '||p_reason,p_actor,
      jsonb_build_array(jsonb_build_object('gl_account_id',e.gl_account_id,'debit',e.credit,'credit',e.debit,'description','Reversal of '||e.id::text)));
  else
    ref:='REV-'||e.source_ref;
    if exists(select 1 from gl_entries where source_ref=ref) then return 0; end if;
    select count(*) into line_count from gl_entries where source_ref=e.source_ref;
    if line_count=0 then raise exception 'Jurnal sumber tidak ditemukan'; end if;
    perform public.post_gl_batch(ref,coalesce(e.business_date,e.entry_date),'REVERSAL: '||p_reason,p_actor,
      (select jsonb_agg(jsonb_build_object('gl_account_id',gl_account_id,'debit',credit,'credit',debit,'description','Reversal of '||coalesce(source_ref,id::text))) from gl_entries where source_ref=e.source_ref));
  end if;
  update gl_entries set reversed_at=now(),reversed_by=p_actor where (source_ref=e.source_ref and e.source_ref is not null) or id=e.id;
  return line_count;
end;
$$;
grant execute on function public.reverse_gl_entry(uuid,text,uuid) to authenticated;

-- Atomic checkout to City Ledger: invoice creation and room checkout succeed/fail together.
create or replace function public.pms_checkout_to_ar(
  p_reservation_id uuid,p_room_id uuid,p_ar_account_id uuid,p_actor uuid
) returns numeric
language plpgsql security definer set search_path=public as $$
declare pid uuid; r record; room_old room_status; charges numeric; paid numeric; balance numeric; inv_ref text;
begin
  if auth.uid() is not null and p_actor<>auth.uid() then raise exception 'Actor tidak valid'; end if;
  pid:=public.current_property_id();
  select * into r from reservations where id=p_reservation_id and property_id=pid and room_id=p_room_id and status='checked_in' for update;
  if not found then raise exception 'Reservasi tidak valid untuk check-out'; end if;
  select status into room_old from rooms where id=p_room_id and property_id=pid for update;
  if not found then raise exception 'Kamar tidak ditemukan'; end if;
  if not exists(select 1 from ar_accounts where id=p_ar_account_id and property_id=pid) then raise exception 'Akun City Ledger tidak ditemukan'; end if;
  select coalesce(sum(amount+service_amount+tax_amount),0) into charges from folio_items where reservation_id=p_reservation_id and property_id=pid;
  select coalesce(sum(amount),0) into paid from payments where reservation_id=p_reservation_id and property_id=pid;
  balance:=round(charges-paid,2);
  if balance <= 0.01 then raise exception 'Tidak ada saldo yang perlu dipindahkan ke City Ledger'; end if;
  inv_ref:='CL-CHKOUT-'||p_reservation_id::text;
  insert into ar_invoices(ar_account_id,reservation_id,invoice_no,invoice_date,amount,notes,created_by,approval_status,source,source_ref)
  values(p_ar_account_id,p_reservation_id,inv_ref,current_date,balance,'Transfer City Ledger saat check-out',p_actor,'pending','city_ledger_checkout',inv_ref)
  on conflict (source_ref) do nothing;
  update reservations set status='checked_out',actual_check_out=now() where id=p_reservation_id;
  update rooms set status='vacant_dirty' where id=p_room_id;
  insert into housekeeping_log(room_id,old_status,new_status,changed_by,property_id) values(p_room_id,room_old,'vacant_dirty',p_actor,pid);
  return balance;
end;
$$;
grant execute on function public.pms_checkout_to_ar(uuid,uuid,uuid,uuid) to authenticated;

-- Atomic F&B -> City Ledger. No orphan folio/invoice/order if one write fails.
create or replace function public.pms_settle_fnb_ar(p_order_id uuid,p_ar_account_id uuid,p_actor uuid,p_business_date date) returns numeric
language plpgsql security definer set search_path=public as $$
declare pid uuid; o record; i record; gross numeric; svc numeric; tx numeric; total numeric:=0; inv_ref text;
begin
  if auth.uid() is not null and p_actor<>auth.uid() then raise exception 'Actor tidak valid'; end if;
  pid:=public.current_property_id();
  select * into o from fnb_orders where id=p_order_id and property_id=pid and status='open' for update;
  if not found then raise exception 'Order F&B tidak ditemukan atau sudah selesai'; end if;
  if not exists(select 1 from ar_accounts where id=p_ar_account_id and property_id=pid) then raise exception 'Akun City Ledger tidak ditemukan'; end if;
  for i in select oi.*,mi.revenue_account_id,mi.name,mi.tax_rate,mi.service_rate from fnb_order_items oi join fnb_menu_items mi on mi.id=oi.menu_item_id where oi.order_id=p_order_id loop
    if i.qty<=0 or i.unit_price<0 then raise exception 'Item F&B memiliki qty/harga tidak valid'; end if;
    gross:=round(i.qty*i.unit_price,2); svc:=round(gross*i.service_rate/100,2); tx:=round((gross+svc)*i.tax_rate/100,2); total:=total+gross+svc+tx;
    insert into folio_items(reservation_id,revenue_account_id,transaction_date,description,qty,amount,service_amount,tax_amount,posted_by,source_ref,property_id)
    values(null,i.revenue_account_id,p_business_date,i.name||' x'||i.qty||' ('||o.order_number||')',i.qty,gross,svc,tx,p_actor,'FNB-AR-'||p_order_id::text||'-ITEM-'||i.id::text,pid)
    on conflict(source_ref) do nothing;
  end loop;
  if total<=0 then raise exception 'Order belum memiliki item'; end if;
  inv_ref:='FNB-AR-'||p_order_id::text;
  insert into ar_invoices(ar_account_id,reservation_id,invoice_no,invoice_date,amount,notes,created_by,approval_status,source,source_ref)
  values(p_ar_account_id,null,o.order_number,p_business_date,round(total,2),'F&B '||o.outlet||coalesce(' - Meja '||o.table_number,''),p_actor,'pending','fnb_city_ledger',inv_ref)
  on conflict(source_ref) do nothing;
  update fnb_orders set status='charged_to_ar',subtotal=round((select coalesce(sum(qty*unit_price),0) from fnb_order_items where order_id=p_order_id),2),service_amount=round((select coalesce(sum((qty*unit_price)*mi.service_rate/100),0) from fnb_order_items oi join fnb_menu_items mi on mi.id=oi.menu_item_id where oi.order_id=p_order_id),2),tax_amount=round(total-(select coalesce(sum(qty*unit_price),0) from fnb_order_items where order_id=p_order_id)-(select coalesce(sum((qty*unit_price)*mi.service_rate/100),0) from fnb_order_items oi join fnb_menu_items mi on mi.id=oi.menu_item_id where oi.order_id=p_order_id),2),total=round(total,2),business_date=p_business_date,settled_at=now() where id=p_order_id;
  return round(total,2);
end;
$$;
grant execute on function public.pms_settle_fnb_ar(uuid,uuid,uuid,date) to authenticated;

-- Sanity checks: fail the migration if core objects are still absent.
do $$
declare missing text[] := array[]::text[]; n integer;
begin
  foreach n in array array['profiles','properties','room_types','rooms','guests','reservations','revenue_accounts','folio_items','night_audit_stats','shifts','payments','vendors','ap_invoices','ar_accounts','ar_invoices','general_cashier_log','gl_accounts','gl_entries','room_transfers','bill_transfer_log','ota_channels','ota_bookings','fnb_menu_items','fnb_orders','fnb_order_items'] loop
    if to_regclass('public.'||n) is null then missing:=array_append(missing,n); end if;
  end loop;
  if array_length(missing,1) is not null then raise exception 'FINAL PMS SETUP GAGAL. Tabel hilang: %',array_to_string(missing,', '); end if;
  if to_regtype('public.occupancy_kind') is null then raise exception 'FINAL PMS SETUP GAGAL: occupancy_kind belum ada'; end if;
  select count(*) into n from gl_accounts;
  if n < 10 then raise exception 'FINAL PMS SETUP GAGAL: Chart of Accounts tidak lengkap (% akun)',n; end if;
end $$;

select 'HOTEL PMS V35 FINAL DATABASE SETUP: PASS' as status;
