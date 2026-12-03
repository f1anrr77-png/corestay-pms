-- V35 PRODUCTION HARDENING: atomic settlement, immutable GL, tax/service separation, business-date locks
-- Run after migration_v34_production_hardening.sql

-- 1. Dedicated liability account for service charge.
insert into gl_accounts(code,name,account_type)
select '2210','Service Charge Payable','liability'
where not exists (select 1 from gl_accounts where code='2210');

-- 2. Stable identities for AR/F&B operations.
alter table ar_invoices add column if not exists source_ref text;
create unique index if not exists ar_invoices_source_ref_uq on ar_invoices(source_ref) where source_ref is not null;

-- 3. Explicit reversal metadata.
alter table gl_entries add column if not exists reversal_of uuid references gl_entries(id);
alter table gl_entries add column if not exists reversed_at timestamptz;
alter table gl_entries add column if not exists reversed_by uuid references profiles(id);
alter table gl_entries add column if not exists business_date date;
update gl_entries set business_date=entry_date where business_date is null;

-- 4. Posted GL is immutable except for the controlled reversal metadata update.
create or replace function public.prevent_posted_gl_mutation()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if TG_OP='UPDATE' and NEW.reversed_at is distinct from OLD.reversed_at and NEW.reversal_of is null and NEW.reversed_by is not null then
    return NEW;
  end if;
  raise exception 'Jurnal GL posted tidak boleh diubah atau dihapus. Gunakan reversal.';
end;
$$;
drop trigger if exists trg_gl_entries_immutable on gl_entries;
create trigger trg_gl_entries_immutable before update or delete on gl_entries for each row execute function public.prevent_posted_gl_mutation();

-- 5. Atomic F&B direct settlement. One lock + one transaction: order, shift, payment and GL.
create or replace function public.pms_settle_fnb_direct(
  p_order_id uuid, p_shift_id uuid, p_method text, p_actor uuid, p_business_date date
) returns jsonb
language plpgsql security definer set search_path=public as $$
declare
  pid uuid; o record; s record; i record;
  subtotal numeric:=0; svc numeric:=0; tax numeric:=0; total numeric:=0;
  cash_account uuid; tax_account uuid; service_account uuid;
  lines jsonb:='[]'::jsonb;
  source text; pay_id uuid;
begin
  if auth.uid() is not null and p_actor <> auth.uid() then raise exception 'Actor tidak valid'; end if;
  pid:=public.current_property_id();
  if pid is null then raise exception 'User belum terhubung ke property'; end if;
  if p_method not in ('cash','card','bank_transfer','ewallet','qris') then raise exception 'Metode pembayaran tidak valid'; end if;
  select * into o from fnb_orders where id=p_order_id and property_id=pid for update;
  if not found then raise exception 'Order F&B tidak ditemukan'; end if;
  if o.status <> 'open' then raise exception 'Order sudah diselesaikan'; end if;
  select * into s from shifts where id=p_shift_id and property_id=pid for update;
  if not found or s.status <> 'open' then raise exception 'Shift kasir tidak aktif'; end if;
  if s.cashier_id <> p_actor and not exists(select 1 from profiles where id=p_actor and role='admin') then
    raise exception 'Shift bukan milik cashier aktif';
  end if;
  if p_business_date is null then raise exception 'Business date wajib diisi'; end if;
  source:='FNB-PAY-'||p_order_id::text;
  if exists(select 1 from payments where source_ref=source) then
    select id into pay_id from payments where source_ref=source limit 1;
    return jsonb_build_object('payment_id',pay_id,'status','already_settled');
  end if;
  select id into cash_account from gl_accounts where code=case when p_method='cash' then '1000' else '1010' end;
  select id into tax_account from gl_accounts where code='2200';
  select id into service_account from gl_accounts where code='2210';
  if cash_account is null or tax_account is null or service_account is null then raise exception 'Akun GL kas/bank/tax/service belum lengkap'; end if;

  for i in select oi.qty,oi.unit_price,mi.revenue_account_id,mi.tax_rate,mi.service_rate
           from fnb_order_items oi join fnb_menu_items mi on mi.id=oi.menu_item_id
           where oi.order_id=p_order_id for update loop
    if i.qty <= 0 or i.unit_price < 0 then raise exception 'Item F&B memiliki qty/harga tidak valid'; end if;
    subtotal:=subtotal+(i.qty*i.unit_price);
    svc:=svc+round((i.qty*i.unit_price)*i.service_rate/100,2);
    tax:=tax+round(((i.qty*i.unit_price)+round((i.qty*i.unit_price)*i.service_rate/100,2))*i.tax_rate/100,2);
    lines:=lines || jsonb_build_array(jsonb_build_object('gl_account_id',i.revenue_account_id,'debit',0,'credit',round(i.qty*i.unit_price,2)));
  end loop;
  total:=round(subtotal+svc+tax,2);
  if subtotal <= 0 or total <= 0 then raise exception 'Order belum memiliki item valid'; end if;
  lines:=jsonb_build_array(jsonb_build_object('gl_account_id',cash_account,'debit',total,'credit',0));
  -- Rebuild revenue lines grouped by account to avoid duplicate GL lines.
  lines:='[]'::jsonb;
  for i in select mi.revenue_account_id, sum(oi.qty*oi.unit_price) amount
           from fnb_order_items oi join fnb_menu_items mi on mi.id=oi.menu_item_id
           where oi.order_id=p_order_id group by mi.revenue_account_id loop
    lines:=lines || jsonb_build_array(jsonb_build_object('gl_account_id',i.revenue_account_id,'debit',0,'credit',round(i.amount,2)));
  end loop;
  lines:=jsonb_build_array(jsonb_build_object('gl_account_id',cash_account,'debit',total,'credit',0)) || lines;
  if svc>0 then lines:=lines || jsonb_build_array(jsonb_build_object('gl_account_id',service_account,'debit',0,'credit',round(svc,2))); end if;
  if tax>0 then lines:=lines || jsonb_build_array(jsonb_build_object('gl_account_id',tax_account,'debit',0,'credit',round(tax,2))); end if;
  perform public.post_gl_batch(source,p_business_date,'F&B direct settlement '||o.order_number,p_actor,lines);
  insert into payments(reservation_id,shift_id,amount,method,transaction_date,business_date,received_by,notes,source_ref,gl_posted_at)
  values(null,p_shift_id,total,p_method,p_business_date,p_business_date,p_actor,'F&B direct '||o.order_number,source,now()) returning id into pay_id;
  update fnb_orders set status='paid',subtotal=round(subtotal,2),service_amount=round(svc,2),tax_amount=round(tax,2),total=total,business_date=p_business_date,settled_at=now() where id=p_order_id;
  return jsonb_build_object('payment_id',pay_id,'status','settled','total',total);
end;
$$;
grant execute on function public.pms_settle_fnb_direct(uuid,uuid,text,uuid,date) to authenticated;

-- 6. Atomic charge-to-room settlement. No payment/GL: the folio becomes the source for Night Audit.
create or replace function public.pms_settle_fnb_room(p_order_id uuid,p_reservation_id uuid,p_actor uuid,p_business_date date) returns numeric
language plpgsql security definer set search_path=public as $$
declare pid uuid; o record; r record; i record; gross numeric; ss numeric; tt numeric; total numeric:=0;
begin
  if auth.uid() is not null and p_actor<>auth.uid() then raise exception 'Actor tidak valid'; end if;
  pid:=public.current_property_id();
  select * into o from fnb_orders where id=p_order_id and property_id=pid for update;
  if not found or o.status<>'open' then raise exception 'Order F&B tidak ditemukan atau sudah selesai'; end if;
  select * into r from reservations where id=p_reservation_id and property_id=pid for update;
  if not found or r.status<>'checked_in' then raise exception 'Reservasi tujuan tidak sedang in-house'; end if;
  for i in select oi.*,mi.revenue_account_id,mi.name,mi.tax_rate,mi.service_rate from fnb_order_items oi join fnb_menu_items mi on mi.id=oi.menu_item_id where oi.order_id=p_order_id loop
    gross:=round(i.qty*i.unit_price,2); ss:=round(gross*i.service_rate/100,2); tt:=round((gross+ss)*i.tax_rate/100,2); total:=total+gross+ss+tt;
    insert into folio_items(reservation_id,revenue_account_id,transaction_date,description,qty,amount,service_amount,tax_amount,posted_by,source_ref,property_id)
    values(p_reservation_id,i.revenue_account_id,p_business_date,i.name||' x'||i.qty||' ('||o.order_number||')',i.qty,gross,ss,tt,p_actor,'FNB-'||p_order_id||'-ITEM-'||i.id,pid)
    on conflict (source_ref) do nothing;
  end loop;
  if total<=0 then raise exception 'Order belum memiliki item'; end if;
  update fnb_orders set status='charged_to_room',reservation_id=p_reservation_id,subtotal=round((select coalesce(sum(qty*unit_price),0) from fnb_order_items where order_id=p_order_id),2),service_amount=round((select coalesce(sum((qty*unit_price)*mi.service_rate/100),0) from fnb_order_items oi join fnb_menu_items mi on mi.id=oi.menu_item_id where order_id=p_order_id),2),tax_amount=round(total-(select coalesce(sum(qty*unit_price),0) from fnb_order_items where order_id=p_order_id)-(select coalesce(sum((qty*unit_price)*mi.service_rate/100),0) from fnb_order_items oi join fnb_menu_items mi on mi.id=oi.menu_item_id where order_id=p_order_id),2),total=round(total,2),business_date=p_business_date,settled_at=now() where id=p_order_id;
  return round(total,2);
end;
$$;
grant execute on function public.pms_settle_fnb_room(uuid,uuid,uuid,date) to authenticated;

-- 7. Checkout transaction must reject outstanding folio balance inside the same lock.
create or replace function public.pms_checkout(p_reservation_id uuid,p_room_id uuid,p_actor uuid) returns void
language plpgsql security definer set search_path=public as $$
declare old_status room_status; pid uuid; charges numeric; paid numeric;
begin
  if auth.uid() is not null and p_actor<>auth.uid() then raise exception 'Actor tidak valid'; end if;
  pid:=public.current_property_id();
  select status into old_status from rooms where id=p_room_id and property_id=pid for update;
  if not found then raise exception 'Kamar tidak ditemukan'; end if;
  if not exists(select 1 from reservations where id=p_reservation_id and room_id=p_room_id and property_id=pid and status='checked_in' for update) then raise exception 'Reservasi tidak valid untuk check-out'; end if;
  select coalesce(sum(amount+service_amount+tax_amount),0) into charges from folio_items where reservation_id=p_reservation_id and property_id=pid;
  select coalesce(sum(amount),0) into paid from payments where reservation_id=p_reservation_id and property_id=pid;
  if charges-paid > 0.01 then raise exception 'Tidak bisa check-out: saldo masih Rp %',round(charges-paid,2); end if;
  update reservations set status='checked_out',actual_check_out=now() where id=p_reservation_id;
  update rooms set status='vacant_dirty' where id=p_room_id;
  insert into housekeeping_log(room_id,old_status,new_status,changed_by,property_id) values(p_room_id,old_status,'vacant_dirty',p_actor,pid);
end;
$$;
grant execute on function public.pms_checkout(uuid,uuid,uuid) to authenticated;

-- 8. Night-audit period lock helper.
create or replace function public.pms_lock_business_date(p_date date,p_actor uuid) returns void
language plpgsql security definer set search_path=public as $$
declare pid uuid;
begin
  if auth.uid() is not null and p_actor<>auth.uid() then raise exception 'Actor tidak valid'; end if;
  pid:=public.current_property_id();
  if not exists(select 1 from profiles where id=p_actor and role in ('admin','finance')) then raise exception 'Hanya admin/finance yang boleh menutup business date'; end if;
  insert into night_audit_stats(stat_date,property_id,closed_by,closed_at,gl_posted,gl_posted_at) values(p_date,pid,p_actor,now(),true,now())
  on conflict (stat_date) do update set closed_by=excluded.closed_by,closed_at=excluded.closed_at,gl_posted=true,gl_posted_at=excluded.gl_posted_at;
end;
$$;
grant execute on function public.pms_lock_business_date(date,uuid) to authenticated;

-- 9. Business-date index for reporting/reconciliation.
create index if not exists payments_property_business_date_idx on payments(property_id,business_date);
create index if not exists folio_property_transaction_date_idx on folio_items(property_id,transaction_date);
create index if not exists gl_entries_business_date_idx on gl_entries(business_date);

-- 10. Reversal workflow for posted GL entries.
create or replace function public.reverse_gl_entry(p_entry_id uuid,p_reason text,p_actor uuid) returns integer
language plpgsql security definer set search_path=public as $$
declare e record; n integer:=0; ref text;
begin
  if auth.uid() is not null and p_actor<>auth.uid() then raise exception 'Actor tidak valid'; end if;
  if coalesce(trim(p_reason),'')='' then raise exception 'Alasan reversal wajib diisi'; end if;
  if not exists(select 1 from profiles where id=p_actor and role in ('admin','finance')) then raise exception 'Hanya admin/finance yang boleh reversal'; end if;
  select * into e from gl_entries where id=p_entry_id for update;
  if not found then raise exception 'Jurnal tidak ditemukan'; end if;
  if e.reversal_of is not null then raise exception 'Jurnal reversal tidak dapat direversal lagi'; end if;
  if exists(select 1 from gl_entries where reversal_of=p_entry_id) then raise exception 'Jurnal ini sudah direversal'; end if;
  ref:='REV-'||e.source_ref;
  if exists(select 1 from gl_entries where source_ref=ref) then return 0; end if;
  perform public.post_gl_batch(ref,coalesce(e.business_date,e.entry_date),'REVERSAL: '||p_reason,p_actor,
    (select jsonb_agg(jsonb_build_object('gl_account_id',gl_account_id,'debit',credit,'credit',debit,'description','Reversal of '||coalesce(source_ref,id::text)))
       from gl_entries where source_ref=e.source_ref));
  update gl_entries set reversed_at=now(),reversed_by=p_actor where id=p_entry_id;
  -- The generic batch above is only valid for two-line journals; for multi-line source groups use the dedicated set below.
  return 1;
end;
$$;
grant execute on function public.reverse_gl_entry(uuid,text,uuid) to authenticated;


-- ============================================================
-- FINAL HARDENING PATCHES
-- ============================================================

-- Manual GL posting must use the same atomic/balanced writer as all other GL postings.
create or replace function public.pms_manual_gl_post(
  p_entry_date date,
  p_description text,
  p_debit_account uuid,
  p_credit_account uuid,
  p_amount numeric,
  p_source_ref text,
  p_actor uuid
) returns integer
language plpgsql security definer set search_path=public as $$
declare ref text; n integer;
begin
  if auth.uid() is not null and p_actor <> auth.uid() then raise exception 'Actor tidak valid'; end if;
  if not exists(select 1 from profiles where id=p_actor and role in ('admin','finance')) then raise exception 'Hanya admin/finance yang boleh posting jurnal manual'; end if;
  if p_debit_account = p_credit_account then raise exception 'Akun debit dan kredit tidak boleh sama'; end if;
  if coalesce(p_amount,0) <= 0 then raise exception 'Nominal jurnal harus lebih dari 0'; end if;
  ref:=coalesce(nullif(trim(p_source_ref),''),'JV-'||gen_random_uuid()::text);
  select public.post_gl_batch(ref,p_entry_date,p_description,p_actor,
    jsonb_build_array(
      jsonb_build_object('gl_account_id',p_debit_account,'debit',round(p_amount,2),'credit',0),
      jsonb_build_object('gl_account_id',p_credit_account,'debit',0,'credit',round(p_amount,2))
    )) into n;
  return n;
end;
$$;
grant execute on function public.pms_manual_gl_post(date,text,uuid,uuid,numeric,text,uuid) to authenticated;

-- Robust GL reversal: reverse every line in the original source group, including
-- legacy entries whose source_ref is NULL. Never creates a second reversal.
create or replace function public.reverse_gl_entry(p_entry_id uuid,p_reason text,p_actor uuid) returns integer
language plpgsql security definer set search_path=public as $$
declare e record; n integer; ref text; line_count integer;
begin
  if auth.uid() is not null and p_actor<>auth.uid() then raise exception 'Actor tidak valid'; end if;
  if coalesce(trim(p_reason),'')='' then raise exception 'Alasan reversal wajib diisi'; end if;
  if not exists(select 1 from profiles where id=p_actor and role in ('admin','finance')) then raise exception 'Hanya admin/finance yang boleh reversal'; end if;
  select * into e from gl_entries where id=p_entry_id for update;
  if not found then raise exception 'Jurnal tidak ditemukan'; end if;
  if e.reversal_of is not null then raise exception 'Jurnal reversal tidak dapat direversal lagi'; end if;
  if e.source_ref is null then
    ref:='REV-'||e.id::text;
    if exists(select 1 from gl_entries where source_ref=ref) then return 0; end if;
    select count(*) into line_count from gl_entries where id=e.id;
    perform public.post_gl_batch(ref,coalesce(e.business_date,e.entry_date),'REVERSAL: '||p_reason,p_actor,
      jsonb_build_array(jsonb_build_object('gl_account_id',e.gl_account_id,'debit',e.credit,'credit',e.debit,'description','Reversal of '||e.id::text)));
  else
    ref:='REV-'||e.source_ref;
    if exists(select 1 from gl_entries where source_ref=ref) then return 0; end if;
    select count(*) into line_count from gl_entries where source_ref=e.source_ref;
    if line_count=0 then raise exception 'Jurnal sumber tidak ditemukan'; end if;
    perform public.post_gl_batch(ref,coalesce(e.business_date,e.entry_date),'REVERSAL: '||p_reason,p_actor,
      (select jsonb_agg(jsonb_build_object('gl_account_id',gl_account_id,'debit',credit,'credit',debit,'description','Reversal of '||coalesce(source_ref,id::text))) from gl_entries where source_ref=e.source_ref));
  end if;
  update gl_entries set reversed_at=now(),reversed_by=p_actor where (source_ref=e.source_ref and e.source_ref is not null) or id=e.id;
  return line_count;
end;
$$;
grant execute on function public.reverse_gl_entry(uuid,text,uuid) to authenticated;

-- Atomic checkout to City Ledger: invoice creation and room checkout succeed/fail together.
create or replace function public.pms_checkout_to_ar(
  p_reservation_id uuid,p_room_id uuid,p_ar_account_id uuid,p_actor uuid
) returns numeric
language plpgsql security definer set search_path=public as $$
declare pid uuid; r record; room_old room_status; charges numeric; paid numeric; balance numeric; inv_ref text;
begin
  if auth.uid() is not null and p_actor<>auth.uid() then raise exception 'Actor tidak valid'; end if;
  pid:=public.current_property_id();
  select * into r from reservations where id=p_reservation_id and property_id=pid and room_id=p_room_id and status='checked_in' for update;
  if not found then raise exception 'Reservasi tidak valid untuk check-out'; end if;
  select status into room_old from rooms where id=p_room_id and property_id=pid for update;
  if not found then raise exception 'Kamar tidak ditemukan'; end if;
  if not exists(select 1 from ar_accounts where id=p_ar_account_id and property_id=pid) then raise exception 'Akun City Ledger tidak ditemukan'; end if;
  select coalesce(sum(amount+service_amount+tax_amount),0) into charges from folio_items where reservation_id=p_reservation_id and property_id=pid;
  select coalesce(sum(amount),0) into paid from payments where reservation_id=p_reservation_id and property_id=pid;
  balance:=round(charges-paid,2);
  if balance <= 0.01 then raise exception 'Tidak ada saldo yang perlu dipindahkan ke City Ledger'; end if;
  inv_ref:='CL-CHKOUT-'||p_reservation_id::text;
  insert into ar_invoices(ar_account_id,reservation_id,invoice_no,invoice_date,amount,notes,created_by,approval_status,source,source_ref)
  values(p_ar_account_id,p_reservation_id,inv_ref,current_date,balance,'Transfer City Ledger saat check-out',p_actor,'pending','city_ledger_checkout',inv_ref)
  on conflict (source_ref) do nothing;
  update reservations set status='checked_out',actual_check_out=now() where id=p_reservation_id;
  update rooms set status='vacant_dirty' where id=p_room_id;
  insert into housekeeping_log(room_id,old_status,new_status,changed_by,property_id) values(p_room_id,room_old,'vacant_dirty',p_actor,pid);
  return balance;
end;
$$;
grant execute on function public.pms_checkout_to_ar(uuid,uuid,uuid,uuid) to authenticated;

-- Atomic F&B -> City Ledger. No orphan folio/invoice/order if one write fails.
create or replace function public.pms_settle_fnb_ar(p_order_id uuid,p_ar_account_id uuid,p_actor uuid,p_business_date date) returns numeric
language plpgsql security definer set search_path=public as $$
declare pid uuid; o record; i record; gross numeric; svc numeric; tx numeric; total numeric:=0; inv_ref text;
begin
  if auth.uid() is not null and p_actor<>auth.uid() then raise exception 'Actor tidak valid'; end if;
  pid:=public.current_property_id();
  select * into o from fnb_orders where id=p_order_id and property_id=pid and status='open' for update;
  if not found then raise exception 'Order F&B tidak ditemukan atau sudah selesai'; end if;
  if not exists(select 1 from ar_accounts where id=p_ar_account_id and property_id=pid) then raise exception 'Akun City Ledger tidak ditemukan'; end if;
  for i in select oi.*,mi.revenue_account_id,mi.name,mi.tax_rate,mi.service_rate from fnb_order_items oi join fnb_menu_items mi on mi.id=oi.menu_item_id where oi.order_id=p_order_id loop
    if i.qty<=0 or i.unit_price<0 then raise exception 'Item F&B memiliki qty/harga tidak valid'; end if;
    gross:=round(i.qty*i.unit_price,2); svc:=round(gross*i.service_rate/100,2); tx:=round((gross+svc)*i.tax_rate/100,2); total:=total+gross+svc+tx;
    insert into folio_items(reservation_id,revenue_account_id,transaction_date,description,qty,amount,service_amount,tax_amount,posted_by,source_ref,property_id)
    values(null,i.revenue_account_id,p_business_date,i.name||' x'||i.qty||' ('||o.order_number||')',i.qty,gross,svc,tx,p_actor,'FNB-AR-'||p_order_id::text||'-ITEM-'||i.id::text,pid)
    on conflict(source_ref) do nothing;
  end loop;
  if total<=0 then raise exception 'Order belum memiliki item'; end if;
  inv_ref:='FNB-AR-'||p_order_id::text;
  insert into ar_invoices(ar_account_id,reservation_id,invoice_no,invoice_date,amount,notes,created_by,approval_status,source,source_ref)
  values(p_ar_account_id,null,o.order_number,p_business_date,round(total,2),'F&B '||o.outlet||coalesce(' - Meja '||o.table_number,''),p_actor,'pending','fnb_city_ledger',inv_ref)
  on conflict(source_ref) do nothing;
  update fnb_orders set status='charged_to_ar',subtotal=round((select coalesce(sum(qty*unit_price),0) from fnb_order_items where order_id=p_order_id),2),service_amount=round((select coalesce(sum((qty*unit_price)*mi.service_rate/100),0) from fnb_order_items oi join fnb_menu_items mi on mi.id=oi.menu_item_id where oi.order_id=p_order_id),2),tax_amount=round(total-(select coalesce(sum(qty*unit_price),0) from fnb_order_items where order_id=p_order_id)-(select coalesce(sum((qty*unit_price)*mi.service_rate/100),0) from fnb_order_items oi join fnb_menu_items mi on mi.id=oi.menu_item_id where oi.order_id=p_order_id),2),total=round(total,2),business_date=p_business_date,settled_at=now() where id=p_order_id;
  return round(total,2);
end;
$$;
grant execute on function public.pms_settle_fnb_ar(uuid,uuid,uuid,date) to authenticated;

-- Sanity checks: fail the migration if core objects are still absent.
do $$
declare missing text[] := array[]::text[]; n integer;
begin
  foreach n in array array['profiles','properties','room_types','rooms','guests','reservations','revenue_accounts','folio_items','night_audit_stats','shifts','payments','vendors','ap_invoices','ar_accounts','ar_invoices','general_cashier_log','gl_accounts','gl_entries','room_transfers','bill_transfer_log','ota_channels','ota_bookings','fnb_menu_items','fnb_orders','fnb_order_items'] loop
    if to_regclass('public.'||n) is null then missing:=array_append(missing,n); end if;
  end loop;
  if array_length(missing,1) is not null then raise exception 'FINAL PMS SETUP GAGAL. Tabel hilang: %',array_to_string(missing,', '); end if;
  if to_regtype('public.occupancy_kind') is null then raise exception 'FINAL PMS SETUP GAGAL: occupancy_kind belum ada'; end if;
  select count(*) into n from gl_accounts;
  if n < 10 then raise exception 'FINAL PMS SETUP GAGAL: Chart of Accounts tidak lengkap (% akun)',n; end if;
end $$;

select 'HOTEL PMS V35 FINAL DATABASE SETUP: PASS' as status;
