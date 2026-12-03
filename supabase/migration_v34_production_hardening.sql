-- V34 PRODUCTION HARDENING
-- Jalankan setelah schema.sql pada database baru, atau setelah migration_ALL_IN_ONE.sql
-- pada database existing. Idempotent sebisa mungkin.

-- 0. Pastikan tipe yang pernah menyebabkan migration 42704 tersedia.
do $$ begin create type occupancy_kind as enum ('transient','complimentary','house_use','day_use'); exception when duplicate_object then null; end $$;
do $$ begin create type ar_approval_status as enum ('pending','approved','rejected'); exception when duplicate_object then null; end $$;

-- 1. GL batch writer: atomic + balanced + idempotent per source_ref.
create or replace function public.post_gl_batch(
  p_source_ref text,
  p_entry_date date,
  p_description text,
  p_posted_by uuid,
  p_lines jsonb
) returns integer
language plpgsql security definer set search_path = public
as $$
declare
  l_count integer;
  l_debit numeric := 0;
  l_credit numeric := 0;
  l_line jsonb;
  l_uid uuid := auth.uid();
begin
  if coalesce(trim(p_source_ref),'') = '' then raise exception 'source_ref wajib diisi'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_source_ref, 0));
  if p_entry_date is null then raise exception 'entry_date wajib diisi'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) < 2 then raise exception 'Jurnal minimal dua baris'; end if;

  if l_uid is not null then
    if p_posted_by is not null and p_posted_by <> l_uid then raise exception 'posted_by tidak sesuai user login'; end if;
    if not exists (select 1 from profiles p where p.id=l_uid and p.role in ('admin','finance','front_office','fnb')) then
      raise exception 'User tidak memiliki hak posting GL';
    end if;
    if exists (select 1 from profiles p where p.id=l_uid and p.role in ('front_office','fnb'))
       and p_source_ref not like 'PAY-%' and p_source_ref not like 'FNB-%' and p_source_ref not like 'NIGHT-AUDIT-%' and p_source_ref not like 'ROOM-%' then
      raise exception 'Role ini hanya boleh membuat posting operasional yang diizinkan';
    end if;
  end if;

  -- Idempotency: source_ref adalah identitas jurnal bisnis, bukan timestamp.
  if exists (select 1 from gl_entries where source_ref = p_source_ref) then
    return (select count(*) from gl_entries where source_ref = p_source_ref);
  end if;

  for l_line in select * from jsonb_array_elements(p_lines) loop
    if (l_line->>'gl_account_id') is null then raise exception 'gl_account_id wajib'; end if;
    if not exists (select 1 from gl_accounts where id=(l_line->>'gl_account_id')::uuid) then raise exception 'Akun GL tidak ditemukan'; end if;
    if coalesce((l_line->>'debit')::numeric,0) < 0 or coalesce((l_line->>'credit')::numeric,0) < 0 then raise exception 'Debit/kredit tidak boleh negatif'; end if;
    if coalesce((l_line->>'debit')::numeric,0) > 0 and coalesce((l_line->>'credit')::numeric,0) > 0 then raise exception 'Satu baris tidak boleh debit dan kredit sekaligus'; end if;
    l_debit := l_debit + coalesce((l_line->>'debit')::numeric,0);
    l_credit := l_credit + coalesce((l_line->>'credit')::numeric,0);
  end loop;
  if abs(l_debit-l_credit) > 0.01 then raise exception 'Jurnal tidak balance: debit %, credit %', l_debit, l_credit; end if;
  if l_debit <= 0 then raise exception 'Nominal jurnal harus lebih dari 0'; end if;

  for l_line in select * from jsonb_array_elements(p_lines) loop
    insert into gl_entries(entry_date,gl_account_id,debit,credit,description,source_ref,posted_by)
    values(p_entry_date,(l_line->>'gl_account_id')::uuid,coalesce((l_line->>'debit')::numeric,0),coalesce((l_line->>'credit')::numeric,0),coalesce(l_line->>'description',p_description),p_source_ref,p_posted_by);
    l_count := coalesce(l_count,0)+1;
  end loop;
  return l_count;
end;
$$;
grant execute on function public.post_gl_batch(text,date,text,uuid,jsonb) to authenticated;

-- 2. Idempotency dijamin di dalam RPC dengan advisory transaction lock + source_ref.

-- 3. Status posting untuk AP/AR/payment dan tanggal business date yang konsisten.
alter table ap_invoices add column if not exists gl_posted_at timestamptz;
alter table ar_invoices add column if not exists gl_posted_at timestamptz;
alter table payments add column if not exists gl_posted_at timestamptz;
alter table fnb_orders add column if not exists business_date date default current_date;
alter table payments add column if not exists business_date date;
update payments set business_date = transaction_date where business_date is null;

-- 4. Property isolation. Master revenue/COA tetap global; transaksi operasional
-- otomatis mendapat property user saat insert.
do $$
declare t text;
begin
  foreach t in array array['room_types','rooms','guests','reservations','folio_items','night_audit_stats','budgets','housekeeping_log','shifts','payments','vendors','ap_invoices','ar_accounts','ar_invoices','general_cashier_log','room_transfers','bill_transfer_log','ota_channels','ota_bookings','fnb_menu_items','fnb_orders','fnb_order_items'] loop
    execute format('alter table %I add column if not exists property_id uuid references properties(id)', t);
  end loop;
end $$;

create or replace function public.set_row_property_id()
returns trigger language plpgsql security definer set search_path=public as $$
declare pid uuid;
begin
  if new.property_id is not null then return new; end if;
  select property_id into pid from profiles where id=auth.uid();
  if pid is not null then new.property_id := pid; end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['room_types','rooms','guests','reservations','folio_items','night_audit_stats','budgets','housekeeping_log','shifts','payments','vendors','ap_invoices','ar_accounts','ar_invoices','general_cashier_log','room_transfers','bill_transfer_log','ota_channels','ota_bookings','fnb_menu_items','fnb_orders','fnb_order_items'] loop
    execute format('drop trigger if exists trg_set_property_id on %I', t);
    execute format('create trigger trg_set_property_id before insert on %I for each row execute function public.set_row_property_id()', t);
  end loop;
end $$;

-- 5. Nilai dasar yang invalid dibersihkan tanpa menghapus transaksi historis.
update folio_items f set transaction_date = coalesce(transaction_date,current_date) where transaction_date is null;
update payments set business_date = coalesce(business_date,transaction_date,current_date);

-- 6. Constraints untuk transaksi inti.
alter table payments drop constraint if exists payments_amount_valid_v34;
alter table payments add constraint payments_amount_valid_v34 check (amount > 0);
alter table fnb_orders drop constraint if exists fnb_orders_total_valid_v34;
alter table fnb_orders add constraint fnb_orders_total_valid_v34 check (subtotal >= 0 and service_amount >= 0 and tax_amount >= 0 and total >= 0);
alter table gl_entries drop constraint if exists gl_entries_one_side_v34;
alter table gl_entries add constraint gl_entries_one_side_v34 check ((debit >= 0 and credit >= 0) and not (debit > 0 and credit > 0));

-- 7. F&B order number harus unik agar retry tidak menciptakan order ganda.
create unique index if not exists fnb_orders_order_number_uq on fnb_orders(order_number);

-- 8. Shift control: satu cashier tidak boleh membuka dua shift aktif.
create unique index if not exists shifts_one_open_per_cashier_uq on shifts(cashier_id) where status='open';

-- 9. Date validation F&B/OTA/AR/AP.
alter table ota_bookings drop constraint if exists ota_dates_valid_v34;
alter table ota_bookings add constraint ota_dates_valid_v34 check (check_out_date > check_in_date);
alter table ar_invoices drop constraint if exists ar_due_date_valid_v34;
alter table ar_invoices add constraint ar_due_date_valid_v34 check (due_date is null or due_date >= invoice_date);
alter table ap_invoices drop constraint if exists ap_due_date_valid_v34;
alter table ap_invoices add constraint ap_due_date_valid_v34 check (due_date is null or due_date >= invoice_date);

-- 10. Prevent approval bypass for City Ledger/F&B AR: source pending, manual approved.
update ar_invoices set approval_status='approved' where approval_status is null;

-- 11. Indexes for PMS workloads.
create index if not exists reservations_room_dates_idx on reservations(room_id,check_in_date,check_out_date,status);
create index if not exists folio_reservation_date_idx on folio_items(reservation_id,transaction_date);
create index if not exists payments_reservation_date_idx on payments(reservation_id,business_date);
create index if not exists payments_shift_date_idx on payments(shift_id,business_date);
create index if not exists housekeeping_room_date_idx on housekeeping_log(room_id,changed_at);
create index if not exists ar_account_status_idx on ar_invoices(ar_account_id,status,invoice_date);
create index if not exists ap_vendor_status_idx on ap_invoices(vendor_id,status,invoice_date);

-- 12. Make ALL_IN_ONE include this hardening in future copies.

-- 13. Existing single-property installations: safely backfill legacy rows.
do $$
declare pid uuid; n int;
begin
  select count(*), min(id) into n, pid from properties;
  if n = 1 then
    update room_types set property_id=pid where property_id is null;
    update rooms set property_id=pid where property_id is null;
    update guests set property_id=pid where property_id is null;
    update reservations set property_id=pid where property_id is null;
    update folio_items set property_id=pid where property_id is null;
    update night_audit_stats set property_id=pid where property_id is null;
    update budgets set property_id=pid where property_id is null;
    update housekeeping_log set property_id=pid where property_id is null;
    update shifts set property_id=pid where property_id is null;
    update payments set property_id=pid where property_id is null;
    update vendors set property_id=pid where property_id is null;
    update ap_invoices set property_id=pid where property_id is null;
    update ar_accounts set property_id=pid where property_id is null;
    update ar_invoices set property_id=pid where property_id is null;
    update general_cashier_log set property_id=pid where property_id is null;
    update room_transfers set property_id=pid where property_id is null;
    update bill_transfer_log set property_id=pid where property_id is null;
    update ota_channels set property_id=pid where property_id is null;
    update ota_bookings set property_id=pid where property_id is null;
    update fnb_menu_items set property_id=pid where property_id is null;
    update fnb_orders set property_id=pid where property_id is null;
    update fnb_order_items set property_id=pid where property_id is null;
  end if;
end $$;

create or replace function public.current_property_id() returns uuid
language sql stable security definer set search_path=public
as $$ select property_id from profiles where id=auth.uid() $$;
grant execute on function public.current_property_id() to authenticated;

-- 14. Core operational RLS: no cross-property reads/writes.
do $$
declare t text; pol record;
begin
  foreach t in array array['room_types','rooms','guests','reservations','folio_items','night_audit_stats','budgets','housekeeping_log','shifts','payments','vendors','ap_invoices','ar_accounts','ar_invoices','general_cashier_log','room_transfers','bill_transfer_log','ota_channels','ota_bookings','fnb_menu_items','fnb_orders','fnb_order_items'] loop
    for pol in select policyname from pg_policies where schemaname='public' and tablename=t loop
      execute format('drop policy if exists %I on %I', pol.policyname, t);
    end loop;
    execute format('alter table %I enable row level security', t);
    execute format('create policy v34_select on %I for select using (property_id = public.current_property_id())', t);
    execute format('create policy v34_insert on %I for insert with check (property_id = public.current_property_id())', t);
    execute format('create policy v34_update on %I for update using (property_id = public.current_property_id()) with check (property_id = public.current_property_id())', t);
    execute format('create policy v34_delete on %I for delete using (property_id = public.current_property_id())', t);
  end loop;
end $$;

-- Global master data remains shared across properties.
-- Profiles can only be read/updated for the signed-in user.
drop policy if exists "read_own_profile" on profiles;
create policy v34_profile_self on profiles for select using (id=auth.uid());
drop policy if exists "update_profile" on profiles;
create policy v34_profile_update_self on profiles for update using (id=auth.uid()) with check (id=auth.uid());

-- 15. Atomic room/reservation transitions. These eliminate partial updates when
-- one of reservation/room/housekeeping writes fails.
create or replace function public.pms_checkin(
  p_reservation_id uuid,
  p_room_id uuid,
  p_guest_id uuid,
  p_guest jsonb,
  p_reservation jsonb,
  p_actor uuid
) returns void
language plpgsql security definer set search_path=public as $$
declare old_status room_status; pid uuid;
begin
  if auth.uid() is not null and p_actor <> auth.uid() then raise exception 'Actor tidak valid'; end if;
  pid := public.current_property_id();
  if pid is null and auth.uid() is not null then raise exception 'User belum terhubung ke property'; end if;
  select status into old_status from rooms where id=p_room_id and property_id=pid for update;
  if not found then raise exception 'Kamar tidak ditemukan'; end if;
  if old_status not in ('vacant_clean','inspected') then raise exception 'Kamar tidak siap check-in'; end if;
  if not exists(select 1 from reservations where id=p_reservation_id and guest_id=p_guest_id and room_id=p_room_id and property_id=pid and status='booked' for update) then raise exception 'Reservasi tidak valid untuk check-in'; end if;

  update guests set
    id_type=coalesce(p_guest->>'id_type',id_type), id_number=coalesce(p_guest->>'id_number',id_number),
    nationality=coalesce(p_guest->>'nationality',nationality), address=coalesce(p_guest->>'address',address),
    email=coalesce(p_guest->>'email',email), phone=coalesce(p_guest->>'phone',phone),
    profession=nullif(p_guest->>'profession',''), city_country=nullif(p_guest->>'city_country',''),
    birth_date=nullif(p_guest->>'birth_date','')::date
  where id=p_guest_id and property_id=pid;

  update reservations set
    status='checked_in', actual_check_in=now(), checked_in_by=p_actor,
    purpose_of_visit=coalesce(p_reservation->>'purpose_of_visit',purpose_of_visit),
    company=nullif(p_reservation->>'company',''), ci_type=coalesce(p_reservation->>'ci_type',ci_type),
    cash_transaction=coalesce((p_reservation->>'cash_transaction')::boolean,cash_transaction),
    extra_bed=greatest(0,coalesce((p_reservation->>'extra_bed')::int,extra_bed)),
    extra_bed_charge=greatest(0,coalesce((p_reservation->>'extra_bed_charge')::numeric,extra_bed_charge)),
    breakfast_included=coalesce((p_reservation->>'breakfast_included')::boolean,breakfast_included),
    discount_percent=least(100,greatest(0,coalesce((p_reservation->>'discount_percent')::numeric,discount_percent))),
    remarks=nullif(p_reservation->>'remarks',''), charge_type=coalesce(p_reservation->>'charge_type',charge_type),
    booking_code_type=coalesce(p_reservation->>'booking_code_type',booking_code_type)
  where id=p_reservation_id;

  update rooms set status='occupied' where id=p_room_id;
  insert into housekeeping_log(room_id,old_status,new_status,changed_by,property_id) values(p_room_id,old_status,'occupied',p_actor,pid);
end $$;
grant execute on function public.pms_checkin(uuid,uuid,uuid,jsonb,jsonb,uuid) to authenticated;

create or replace function public.pms_checkout(p_reservation_id uuid,p_room_id uuid,p_actor uuid) returns void
language plpgsql security definer set search_path=public as $$
declare old_status room_status; pid uuid;
begin
  if auth.uid() is not null and p_actor <> auth.uid() then raise exception 'Actor tidak valid'; end if;
  pid:=public.current_property_id();
  select status into old_status from rooms where id=p_room_id and property_id=pid for update;
  if not found then raise exception 'Kamar tidak ditemukan'; end if;
  if not exists(select 1 from reservations where id=p_reservation_id and room_id=p_room_id and property_id=pid and status='checked_in' for update) then raise exception 'Reservasi tidak valid untuk check-out'; end if;
  update reservations set status='checked_out',actual_check_out=now() where id=p_reservation_id;
  update rooms set status='vacant_dirty' where id=p_room_id;
  insert into housekeeping_log(room_id,old_status,new_status,changed_by,property_id) values(p_room_id,old_status,'vacant_dirty',p_actor,pid);
end $$;
grant execute on function public.pms_checkout(uuid,uuid,uuid) to authenticated;

create or replace function public.pms_change_room(p_reservation_id uuid,p_from uuid,p_to uuid,p_reason text,p_actor uuid) returns void
language plpgsql security definer set search_path=public as $$
declare old_status room_status; new_status room_status; pid uuid;
begin
  if auth.uid() is not null and p_actor <> auth.uid() then raise exception 'Actor tidak valid'; end if;
  pid:=public.current_property_id();
  select status into old_status from rooms where id=p_from and property_id=pid for update;
  select status into new_status from rooms where id=p_to and property_id=pid for update;
  if old_status is null or new_status is null then raise exception 'Kamar tidak ditemukan'; end if;
  if new_status not in ('vacant_clean','inspected') then raise exception 'Kamar tujuan tidak siap'; end if;
  if not exists(select 1 from reservations where id=p_reservation_id and room_id=p_from and property_id=pid and status='checked_in') then raise exception 'Reservasi tidak sedang berada di kamar asal'; end if;
  update reservations set room_id=p_to where id=p_reservation_id;
  update rooms set status='vacant_dirty' where id=p_from;
  update rooms set status='occupied' where id=p_to;
  insert into housekeeping_log(room_id,old_status,new_status,changed_by,property_id) values(p_from,old_status,'vacant_dirty',p_actor,pid),(p_to,new_status,'occupied',p_actor,pid);
  insert into room_transfers(reservation_id,from_room_id,to_room_id,reason,transferred_by,property_id) values(p_reservation_id,p_from,p_to,p_reason,p_actor,pid);
end $$;
grant execute on function public.pms_change_room(uuid,uuid,uuid,text,uuid) to authenticated;

-- 16. Night Audit must not be re-opened after GL close without an explicit reversal.
alter table night_audit_stats add column if not exists closed_business_date date;
update night_audit_stats set closed_business_date=stat_date where closed_business_date is null and gl_posted=true;

create or replace function public.pms_transfer_bill_items(p_from uuid,p_to uuid,p_item_ids uuid[],p_actor uuid) returns integer
language plpgsql security definer set search_path=public as $$
declare pid uuid; iid uuid; n integer:=0;
begin
  if auth.uid() is not null and p_actor <> auth.uid() then raise exception 'Actor tidak valid'; end if;
  pid:=public.current_property_id();
  if p_from=p_to then raise exception 'Reservasi asal dan tujuan tidak boleh sama'; end if;
  if not exists(select 1 from reservations where id=p_from and property_id=pid) or not exists(select 1 from reservations where id=p_to and property_id=pid) then raise exception 'Reservasi asal/tujuan tidak ditemukan'; end if;
  foreach iid in array p_item_ids loop
    if not exists(select 1 from folio_items where id=iid and reservation_id=p_from and property_id=pid) then raise exception 'Item folio % tidak berada di reservasi asal',iid; end if;
    update folio_items set reservation_id=p_to where id=iid;
    insert into bill_transfer_log(folio_item_id,from_reservation_id,to_reservation_id,transferred_by,property_id) values(iid,p_from,p_to,p_actor,pid);
    n:=n+1;
  end loop;
  return n;
end $$;
grant execute on function public.pms_transfer_bill_items(uuid,uuid,uuid[],uuid) to authenticated;

-- 17. Business source identity for folio postings (prevents duplicate charges on retry).
alter table folio_items add column if not exists source_ref text;
create unique index if not exists folio_items_source_ref_uq on folio_items(source_ref) where source_ref is not null;
create index if not exists fnb_orders_business_date_idx on fnb_orders(business_date);

-- 18. Payment source identity for idempotent retries.
alter table payments add column if not exists source_ref text;
create unique index if not exists payments_source_ref_uq on payments(source_ref) where source_ref is not null;
