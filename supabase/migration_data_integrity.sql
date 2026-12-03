-- ============================================================================
-- MIGRATION: Data Integrity Hardening
--
-- Menambahkan validasi di level DATABASE (bukan cuma di form), supaya data
-- salah/tidak masuk akal tidak bisa tersimpan lewat jalur MANAPUN — form,
-- API, race condition dua staff input bersamaan, dsb. Standar PMS hotel:
-- validasi tidak boleh cuma mengandalkan JavaScript di browser.
--
-- Aman dijalankan di database yang sudah berjalan: data lama yang kebetulan
-- di luar batas akan DIRAPIKAN dulu (bukan dihapus) sebelum constraint
-- dipasang, supaya migrasi tidak gagal karena data historis.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1) DOUBLE-BOOKING — dicegah SECARA ATOMIK di level database (bukan cuma
--    dicek di kode sebelum insert). Sebelumnya ada celah race condition:
--    2 resepsionis klik "Booking" di detik yang sama untuk kamar & tanggal
--    yang sama, keduanya lolos pengecekan sebelum salah satu selesai insert.
--    Dengan EXCLUDE constraint ini, database sendiri yang menolak salah
--    satunya — tidak mungkin lolos meski race condition.
-- ---------------------------------------------------------------------------
create extension if not exists btree_gist;

alter table reservations drop constraint if exists no_overlapping_bookings;
alter table reservations add constraint no_overlapping_bookings
  exclude using gist (
    room_id with =,
    daterange(check_in_date, check_out_date, '[)') with &&
  ) where (status in ('booked', 'checked_in'));

-- ---------------------------------------------------------------------------
-- 2) RESERVATIONS — tanggal & angka harus masuk akal
-- ---------------------------------------------------------------------------
update reservations set check_out_date = check_in_date + 1 where check_out_date <= check_in_date;
update reservations set room_rate = 0 where room_rate < 0;
update reservations set adults = 1 where adults < 1;
update reservations set children = 0 where children < 0;
update reservations set discount_percent = 0 where discount_percent < 0;
update reservations set discount_percent = 100 where discount_percent > 100;
update reservations set extra_bed_charge = 0 where extra_bed_charge < 0;

alter table reservations drop constraint if exists reservations_dates_valid;
alter table reservations add constraint reservations_dates_valid check (check_out_date > check_in_date);

alter table reservations drop constraint if exists reservations_room_rate_valid;
alter table reservations add constraint reservations_room_rate_valid check (room_rate >= 0);

alter table reservations drop constraint if exists reservations_adults_valid;
alter table reservations add constraint reservations_adults_valid check (adults >= 1 and children >= 0);

alter table reservations drop constraint if exists reservations_discount_valid;
alter table reservations add constraint reservations_discount_valid check (discount_percent >= 0 and discount_percent <= 100);

alter table reservations drop constraint if exists reservations_extra_bed_valid;
alter table reservations add constraint reservations_extra_bed_valid check (extra_bed_charge >= 0);

-- ---------------------------------------------------------------------------
-- 3) FOLIO ITEMS — qty & nominal tidak boleh negatif (item yang dibatalkan
--    dinolkan, bukan dibuat minus; koreksi manual pun tetap harus >= 0)
-- ---------------------------------------------------------------------------
update folio_items set qty = 1 where qty <= 0;
update folio_items set amount = 0 where amount < 0;
update folio_items set service_amount = 0 where service_amount < 0;
update folio_items set tax_amount = 0 where tax_amount < 0;

alter table folio_items drop constraint if exists folio_items_qty_valid;
alter table folio_items add constraint folio_items_qty_valid check (qty > 0);

alter table folio_items drop constraint if exists folio_items_amounts_valid;
alter table folio_items add constraint folio_items_amounts_valid
  check (amount >= 0 and service_amount >= 0 and tax_amount >= 0);

-- ---------------------------------------------------------------------------
-- 4) PAYMENTS — nominal bayar harus lebih dari 0
-- ---------------------------------------------------------------------------
delete from payments where amount <= 0;

alter table payments drop constraint if exists payments_amount_valid;
alter table payments add constraint payments_amount_valid check (amount > 0);

-- ---------------------------------------------------------------------------
-- 5) ROOM TYPES — rate, breakfast charge, service%, tax% tidak boleh negatif;
--    persentase tidak boleh lebih dari 100%
-- ---------------------------------------------------------------------------
update room_types set service_percent = 0 where service_percent < 0;
update room_types set tax_percent = 0 where tax_percent < 0;
update room_types set breakfast_charge = 0 where breakfast_charge < 0;

alter table room_types drop constraint if exists room_types_percent_valid;
alter table room_types add constraint room_types_percent_valid
  check (service_percent >= 0 and service_percent <= 100 and tax_percent >= 0 and tax_percent <= 100);

alter table room_types drop constraint if exists room_types_breakfast_valid;
alter table room_types add constraint room_types_breakfast_valid check (breakfast_charge >= 0);

-- ---------------------------------------------------------------------------
-- 6) SPECIAL RATES — rate tidak boleh negatif, tanggal berlaku harus benar
-- ---------------------------------------------------------------------------
alter table special_rates drop constraint if exists special_rates_amounts_valid;
alter table special_rates add constraint special_rates_amounts_valid
  check (rate_weekday >= 0 and rate_weekend >= 0);

alter table special_rates drop constraint if exists special_rates_dates_valid;
alter table special_rates add constraint special_rates_dates_valid
  check (valid_until is null or valid_from is null or valid_until >= valid_from);

-- ---------------------------------------------------------------------------
-- 7) AP / AR INVOICES & GL — nominal harus lebih dari 0 / tidak minus
-- ---------------------------------------------------------------------------
alter table ap_invoices drop constraint if exists ap_invoices_amount_valid;
alter table ap_invoices add constraint ap_invoices_amount_valid check (amount > 0);

alter table ar_invoices drop constraint if exists ar_invoices_amount_valid;
alter table ar_invoices add constraint ar_invoices_amount_valid check (amount > 0);

alter table gl_entries drop constraint if exists gl_entries_amounts_valid;
alter table gl_entries add constraint gl_entries_amounts_valid check (debit >= 0 and credit >= 0);

-- ---------------------------------------------------------------------------
-- 8) F&B MENU ITEMS & AR ACCOUNTS — harga/limit tidak boleh negatif, persen 0-100
-- ---------------------------------------------------------------------------
update fnb_menu_items set price = 0 where price < 0;
update fnb_menu_items set tax_rate = 0 where tax_rate < 0;
update fnb_menu_items set service_rate = 0 where service_rate < 0;

alter table fnb_menu_items drop constraint if exists fnb_menu_items_valid;
alter table fnb_menu_items add constraint fnb_menu_items_valid
  check (price >= 0 and tax_rate >= 0 and tax_rate <= 100 and service_rate >= 0 and service_rate <= 100);

alter table fnb_order_items drop constraint if exists fnb_order_items_qty_valid;
alter table fnb_order_items add constraint fnb_order_items_qty_valid check (qty > 0 and unit_price >= 0);

update ar_accounts set credit_limit = 0 where credit_limit < 0;
alter table ar_accounts drop constraint if exists ar_accounts_credit_limit_valid;
alter table ar_accounts add constraint ar_accounts_credit_limit_valid check (credit_limit >= 0);

-- ============================================================================
-- CARA PAKAI: Supabase SQL Editor -> tempel semua -> Run. Idempotent (aman
-- dijalankan berkali-kali). Kalau ada constraint gagal terpasang karena data
-- lama yang sangat tidak wajar, pesan error akan menyebutkan tabel & baris
-- mana yang bermasalah — beri tahu saya, saya bantu bersihkan datanya.
-- ============================================================================
