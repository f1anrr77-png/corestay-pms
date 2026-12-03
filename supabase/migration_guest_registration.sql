-- ============================================================
-- MIGRATION: Kelengkapan Data Tamu (Guest Registration Card, sesuai SOP hotel)
-- Aman dijalankan di database yang sudah ada
-- ============================================================

alter table guests add column if not exists id_type text; -- KTP / SIM / Paspor / Lainnya
alter table guests add column if not exists nationality text default 'Indonesia';

alter table reservations add column if not exists checked_in_by uuid references profiles(id);
