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
