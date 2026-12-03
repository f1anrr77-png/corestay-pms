-- ============================================================
-- MIGRATION: Perbaikan Kritis RLS — Check-In & Transfer Bill gagal simpan
-- WAJIB dijalankan setelah V.17 (saat login sungguhan diaktifkan)
-- ============================================================

-- Tanpa ini, halaman Check-In (update data tamu: no. identitas, alamat, dll)
-- akan gagal simpan diam-diam / error, karena tabel guests sebelumnya cuma
-- boleh di-INSERT, tidak boleh di-UPDATE.
drop policy if exists "update_guests" on guests;
create policy "update_guests" on guests for update using (auth.role() = 'authenticated');

-- Tanpa ini, fitur Transfer Bill (pindah item tagihan ke kamar lain untuk tamu
-- group) akan gagal, karena folio_items sebelumnya cuma boleh di-INSERT.
drop policy if exists "update_folio_items" on folio_items;
create policy "update_folio_items" on folio_items for update using (auth.role() = 'authenticated');
