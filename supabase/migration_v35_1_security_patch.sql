-- ============================================================================
-- V35.1 SECURITY PATCH (aman dijalankan ulang / idempotent)
-- Menutup: (1) user bisa menaikkan role/property sendiri lewat tabel profiles,
--          (2) register_property bisa dipanggil berulang,
--          (3) policy v34 menghapus pembatasan role (front_office bisa ubah master data),
--          (4) data audit (payments/shifts/dll) bisa dihapus.
-- ============================================================================

-- 1) Proteksi kolom role & property_id pada profiles
create or replace function public.protect_profile_privileged_cols()
returns trigger language plpgsql set search_path=public as $$
begin
  -- auth.uid() null = SQL Editor / service role (admin database) -> diizinkan.
  if auth.uid() is not null
     and coalesce(current_setting('pms.allow_profile_priv', true), '') <> '1'
     and (new.role is distinct from old.role or new.property_id is distinct from old.property_id) then
    raise exception 'Perubahan role/property_id tidak diizinkan.';
  end if;
  return new;
end $$;

drop trigger if exists trg_protect_profile_privileged_cols on public.profiles;
create trigger trg_protect_profile_privileged_cols
  before update on public.profiles
  for each row execute function public.protect_profile_privileged_cols();

-- 2) register_property: hanya untuk user login yang belum terhubung ke property
create or replace function public.register_property(p_name text, p_logo_url text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_property_id uuid;
begin
  if auth.uid() is null then raise exception 'Harus login.'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Nama property wajib diisi.'; end if;
  if exists (select 1 from profiles where id = auth.uid() and property_id is not null) then
    raise exception 'Akun ini sudah terhubung ke sebuah property.';
  end if;

  insert into properties (name, logo_url, owner_id)
  values (trim(p_name), p_logo_url, auth.uid())
  returning id into new_property_id;

  perform set_config('pms.allow_profile_priv', '1', true);
  update profiles set role = 'admin', property_id = new_property_id where id = auth.uid();
  perform set_config('pms.allow_profile_priv', '', true);

  return new_property_id;
end $$;
grant execute on function public.register_property(text, text) to authenticated;

-- 3) Kembalikan pembatasan role (RESTRICTIVE = di-AND dengan policy property v34)
create or replace function public.current_user_role_in(roles text[])
returns boolean language sql stable security definer set search_path=public as $$
  select exists (select 1 from profiles where id = auth.uid() and role::text = any(roles))
$$;
grant execute on function public.current_user_role_in(text[]) to authenticated;

do $$
declare r record; cmd text;
begin
  for r in select * from (values
    ('room_types',     array['insert','update','delete'], array['admin']),
    ('rooms',          array['insert','delete'],          array['admin']),
    ('ota_channels',   array['insert','update','delete'], array['admin']),
    ('budgets',        array['insert','update','delete'], array['admin','finance']),
    ('vendors',        array['insert','update','delete'], array['admin','finance']),
    ('ap_invoices',    array['insert','update','delete'], array['admin','finance']),
    ('ar_accounts',    array['insert','update','delete'], array['admin','finance']),
    ('ar_invoices',    array['delete'],                   array['admin','finance']),
    ('fnb_menu_items', array['insert','update','delete'], array['admin','fnb'])
  ) as v(tbl, cmds, roles) loop
    foreach cmd in array r.cmds loop
      execute format('drop policy if exists %I on %I', 'v351_role_'||cmd, r.tbl);
      if cmd = 'insert' then
        execute format('create policy %I on %I as restrictive for insert to authenticated with check (public.current_user_role_in(%L::text[]))',
                       'v351_role_'||cmd, r.tbl, r.roles);
      elsif cmd = 'update' then
        execute format('create policy %I on %I as restrictive for update to authenticated using (public.current_user_role_in(%L::text[])) with check (public.current_user_role_in(%L::text[]))',
                       'v351_role_'||cmd, r.tbl, r.roles, r.roles);
      else
        execute format('create policy %I on %I as restrictive for delete to authenticated using (public.current_user_role_in(%L::text[]))',
                       'v351_role_'||cmd, r.tbl, r.roles);
      end if;
    end loop;
  end loop;
end $$;

-- 4) Data audit tidak boleh dihapus lewat API (fungsi security definer tetap bisa)
do $$
declare t text;
begin
  foreach t in array array['payments','shifts','general_cashier_log','night_audit_stats','ota_bookings','reservations'] loop
    execute format('drop policy if exists v351_no_delete on %I', t);
    execute format('create policy v351_no_delete on %I as restrictive for delete to authenticated using (false)', t);
  end loop;
end $$;

select 'V35.1 SECURITY PATCH: PASS' as status;
