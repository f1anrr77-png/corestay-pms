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
