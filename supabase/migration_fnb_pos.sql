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
