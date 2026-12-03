-- ============================================================
-- MIGRATION: Add QRIS payment method
-- Aman dijalankan di database yang sudah ada
-- ============================================================
alter type payment_method add value if not exists 'qris';
