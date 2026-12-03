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
