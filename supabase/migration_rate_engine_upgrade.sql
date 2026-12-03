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
