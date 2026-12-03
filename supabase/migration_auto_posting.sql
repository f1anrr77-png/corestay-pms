-- ============================================================
-- MIGRATION: Auto-Posting Infrastructure (AP/AR/GC -> GL)
-- Aman dijalankan di database yang sudah ada
-- ============================================================

-- AP invoice perlu tahu akun beban/aset mana yang di-debit saat dicatat
alter table ap_invoices add column if not exists expense_gl_account_id uuid references gl_accounts(id);

-- Catat metode pembayaran saat AP/AR dilunasi (dibutuhkan untuk posting GL yang benar: Cash vs Bank)
alter table ap_invoices add column if not exists payment_method text;
alter table ar_invoices add column if not exists payment_method text;

-- AR invoice manual (bukan dari checkout City Ledger / F&B) perlu tahu akun revenue mana
-- yang di-kredit, karena tidak melalui folio_items yang biasanya ter-cover Night Audit.
alter table ar_invoices add column if not exists revenue_account_id uuid references revenue_accounts(id);

-- Tandai tanggal Night Audit yang sudah di-posting ke GL (mencegah double-posting)
alter table night_audit_stats add column if not exists gl_posted boolean not null default false;
alter table night_audit_stats add column if not exists gl_posted_at timestamptz;
