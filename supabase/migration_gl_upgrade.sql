-- ============================================================
-- MIGRATION: Standard Chart of Accounts + GL Edit/Delete permissions
-- Aman dijalankan di database yang sudah ada (tidak menghapus data lama)
-- Jalankan di Supabase SQL Editor
-- ============================================================

-- Lengkapi Chart of Accounts standar perhotelan (tidak duplikat kalau kode sudah ada)
insert into gl_accounts (code, name, account_type) values
  ('1000','Cash on Hand','asset'),
  ('1010','Bank Account','asset'),
  ('1020','Petty Cash','asset'),
  ('1100','Accounts Receivable - Trade','asset'),
  ('1150','Accounts Receivable - Employee','asset'),
  ('1200','Inventory - F&B','asset'),
  ('1210','Inventory - Supplies','asset'),
  ('1300','Prepaid Expenses','asset'),
  ('1500','Property & Equipment','asset'),
  ('1510','Accumulated Depreciation','asset'),
  ('2000','Accounts Payable','liability'),
  ('2100','Accrued Expenses','liability'),
  ('2200','Taxes Payable','liability'),
  ('2300','Guest Deposits','liability'),
  ('2400','Unearned Revenue (Advance Booking)','liability'),
  ('2500','Long-term Loan','liability'),
  ('3000','Owner''s Capital','equity'),
  ('3100','Retained Earnings','equity'),
  ('4000','Room Revenue','revenue'),
  ('4100','Food & Beverage Revenue','revenue'),
  ('4200','Other Operating Revenue','revenue'),
  ('5000','Cost of Goods Sold - F&B','expense'),
  ('5100','Payroll Expense','expense'),
  ('5200','Utilities Expense','expense'),
  ('5300','Repair & Maintenance Expense','expense'),
  ('5400','Marketing Expense','expense'),
  ('5500','Admin & General Expense','expense'),
  ('5600','Depreciation Expense','expense')
on conflict (code) do nothing;

-- Izinkan admin/finance mengubah dan menghapus akun GL
drop policy if exists "update_gl_accounts" on gl_accounts;
create policy "update_gl_accounts" on gl_accounts for update using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);
drop policy if exists "delete_gl_accounts" on gl_accounts;
create policy "delete_gl_accounts" on gl_accounts for delete using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);

-- Izinkan admin/finance mengubah dan menghapus baris jurnal
drop policy if exists "update_gl_entries" on gl_entries;
create policy "update_gl_entries" on gl_entries for update using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);
drop policy if exists "delete_gl_entries" on gl_entries;
create policy "delete_gl_entries" on gl_entries for delete using (
  exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('admin','finance'))
);
