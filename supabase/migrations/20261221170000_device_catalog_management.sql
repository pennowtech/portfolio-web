-- Keep scanner identities and physical paths unchanged when a device is renamed or grouped.
create table if not exists public.book_device_aliases (
  source_key text primary key,
  group_key text not null,
  label text not null check (char_length(btrim(label)) between 1 and 100)
);
alter table public.book_device_aliases enable row level security;
revoke all on public.book_device_aliases from anon, authenticated;
grant all on public.book_device_aliases to service_role;

-- An explicit scan or file pick can rediscover a dismissed listing.
alter table public.book_files add column if not exists dismissed_at timestamptz;
create index if not exists book_files_linked_path on public.book_files (path) where book_id is not null;

create or replace view public.book_device_catalog with (security_invoker = true) as
select f.*, a.group_key, a.label as group_label,
  (f.book_id is not null
   or exists (select 1 from public.books_library b where b.file_path = f.path)
   or exists (select 1 from public.book_files copy where copy.path = f.path and copy.book_id is not null)
   or (nullif(f.fingerprint, '') is not null and exists (
     select 1 from public.books_library b where b.file_hash = f.fingerprint
   ))) as library_protected
from public.book_files f
left join public.book_device_aliases a on a.source_key = f.device_key
where f.dismissed_at is null or f.book_id is not null;
revoke all on public.book_device_catalog from public, anon, authenticated;
grant select on public.book_device_catalog to service_role;

-- Compare the catalog revision from the confirmation screen and recheck library ownership at write time.
create or replace function public.dismiss_device_files(entries jsonb)
returns table (file_id uuid)
language sql security invoker set search_path = '' as $$
  update public.book_files f set dismissed_at = now()
  from jsonb_to_recordset(entries) as requested(id uuid, revision timestamptz)
  where f.id = requested.id and f.updated_at = requested.revision
    and f.book_id is null and f.dismissed_at is null
    and exists (select 1 from public.book_device_catalog c where c.id = f.id and not c.library_protected)
  returning f.id;
$$;
revoke all on function public.dismiss_device_files(jsonb) from public, anon, authenticated;
grant execute on function public.dismiss_device_files(jsonb) to service_role;
