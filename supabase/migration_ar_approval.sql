-- ============================================================================
-- MIGRATION: AR Approval Control (City Ledger)
--
-- Saat tamu check-out ke City Ledger, invoice AR otomatis dibuat oleh staf
-- front office TANPA ada kontrol/review dari Finance. Migrasi ini menambahkan
-- lapisan approval: invoice dari City Ledger checkout masuk sebagai PENDING,
-- baru dianggap AR resmi (dan kuitansi penagihan diterbitkan) setelah Finance
-- approve. Invoice yang dibuat manual oleh Finance sendiri (via /ar) otomatis
-- approved (mereka sendiri yang input, tidak perlu approve diri sendiri).
-- ============================================================================

do $$ begin
  create type ar_approval_status as enum ('pending', 'approved', 'rejected');
exception when duplicate_object then null;
end $$;

alter table ar_invoices add column if not exists approval_status ar_approval_status not null default 'approved';
alter table ar_invoices add column if not exists source text not null default 'manual';
alter table ar_invoices add column if not exists approved_by uuid references profiles(id);
alter table ar_invoices add column if not exists approved_at timestamptz;
alter table ar_invoices add column if not exists rejection_reason text;

-- Kuitansi penagihan otomatis butuh nomor kuitansi terpisah dari invoice_no
create sequence if not exists ar_receipt_seq;
alter table ar_invoices add column if not exists receipt_no text;

create or replace function next_ar_receipt_no()
returns text as $$
begin
  return 'KP-' || lpad(nextval('ar_receipt_seq')::text, 5, '0') || '-' || to_char(current_date, 'YYYY');
end;
$$ language plpgsql;

-- ============================================================================
-- CARA PAKAI: Supabase SQL Editor -> tempel -> Run. Idempotent. Data lama
-- otomatis dianggap 'approved' (default), tidak ada yang tiba-tiba hilang
-- dari daftar AR yang sudah berjalan.
-- ============================================================================
