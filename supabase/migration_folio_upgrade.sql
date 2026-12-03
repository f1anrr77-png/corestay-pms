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
