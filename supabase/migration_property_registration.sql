-- ============================================================
-- MIGRATION: Property Registration (multi-owner onboarding)
-- Aman dijalankan di database yang sudah ada
-- ============================================================

create table if not exists properties (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  logo_url text,
  owner_id uuid references profiles(id),
  created_at timestamptz default now()
);

alter table profiles add column if not exists property_id uuid references properties(id);

alter table properties enable row level security;
drop policy if exists "read_all_authenticated" on properties;
create policy "read_all_authenticated" on properties for select using (auth.role() = 'authenticated');

-- Registration function: creates the property and promotes the calling user to admin,
-- linked to that property. Runs as security definer so it can safely update the
-- caller's own profile row (self-registration is not allowed via normal RLS).
create or replace function register_property(p_name text, p_logo_url text)
returns uuid
language plpgsql
security definer
as $$
declare
  new_property_id uuid;
begin
  insert into properties (name, logo_url, owner_id)
  values (p_name, p_logo_url, auth.uid())
  returning id into new_property_id;

  update profiles
  set role = 'admin', property_id = new_property_id
  where id = auth.uid();

  return new_property_id;
end;
$$;

grant execute on function register_property(text, text) to authenticated;

-- Storage bucket for property logos (public read, authenticated upload)
insert into storage.buckets (id, name, public)
values ('property-logos', 'property-logos', true)
on conflict (id) do nothing;

drop policy if exists "public_read_property_logos" on storage.objects;
create policy "public_read_property_logos" on storage.objects
  for select using (bucket_id = 'property-logos');

drop policy if exists "authenticated_upload_property_logos" on storage.objects;
create policy "authenticated_upload_property_logos" on storage.objects
  for insert with check (bucket_id = 'property-logos' and auth.role() = 'authenticated');
