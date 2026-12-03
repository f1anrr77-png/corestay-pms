-- ============================================================================
-- MIGRATION: Reception Menu Support
-- Menambahkan kolom untuk mencatat siapa & kapan reservasi dibatalkan / di-No
-- Show-kan (dipakai oleh Cancellation List & No Show List di menu Reception).
-- ============================================================================

alter table reservations add column if not exists cancelled_by uuid references profiles(id);
alter table reservations add column if not exists cancelled_at timestamptz;

-- ============================================================================
-- CARA PAKAI: Supabase SQL Editor -> tempel -> Run. Idempotent.
-- ============================================================================
