-- ============================================================
-- MIGRATION: Izin hapus folio_items (untuk fitur Koreksi Transaksi)
-- ============================================================
drop policy if exists "delete_folio_items" on folio_items;
create policy "delete_folio_items" on folio_items for delete using (auth.role() = 'authenticated');
