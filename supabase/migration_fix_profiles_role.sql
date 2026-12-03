-- ============================================================
-- MIGRATION: Perbaikan tabel profiles yang tidak lengkap
-- (kolom role tidak ada — kemungkinan schema.sql awal tidak sepenuhnya jalan)
-- Aman dijalankan, tidak akan menghapus data yang sudah ada
-- ============================================================

-- Buat tipe enum role kalau belum ada
do $$ begin
  create type user_role as enum ('admin','front_office','fnb','housekeeping','finance');
exception
  when duplicate_object then null;
end $$;

-- Tambahkan kolom role kalau belum ada (default front_office supaya user lama tidak error)
alter table profiles add column if not exists role user_role not null default 'front_office';

-- Jaga-jaga kalau kolom lain juga sempat ketinggalan
alter table profiles add column if not exists department text;
alter table profiles add column if not exists created_at timestamptz default now();

-- Setelah ini jalan, set akun Anda jadi admin:
-- update profiles set role = 'admin' where id = (select id from auth.users where email = 'EMAIL_ANDA');
