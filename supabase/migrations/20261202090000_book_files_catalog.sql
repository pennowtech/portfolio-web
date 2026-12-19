-- Device catalog: every e-book file the scanner has seen, per device (phone,
-- Kindle, drive, folder), so "which books are on my phone?" can be answered
-- later without the device connected. Separate from books_library: a file
-- only becomes a library book when the user adds it.
-- A file is identified by (device_key, relative_path): the path inside the
-- device's storage, the same whether a phone was reached over ADB or MTP.

create table if not exists public.book_files (
  id uuid primary key default gen_random_uuid(),
  device_key text not null check (char_length(device_key) between 1 and 200),
  device_label text not null default '',
  device_kind text not null default 'folder' check (device_kind in ('phone', 'kindle', 'ereader', 'drive', 'folder')),
  relative_path text not null check (char_length(relative_path) between 1 and 2000),
  path text not null check (char_length(path) between 1 and 2100),
  name text not null default '',
  ext text not null default '',
  size bigint check (size is null or size >= 0),
  modified_at timestamptz,
  title text not null default '',
  author text not null default '',
  isbn text not null default '',
  fingerprint text,
  book_id text references public.books_library (id) on delete set null,
  missing boolean not null default false,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (device_key, relative_path)
);

create index if not exists book_files_device on public.book_files (device_key, missing);
create index if not exists book_files_book on public.book_files (book_id) where book_id is not null;
create index if not exists book_files_fingerprint on public.book_files (fingerprint) where fingerprint is not null;

alter table public.book_files enable row level security;
revoke all on table public.book_files from anon, authenticated;
grant all on table public.book_files to service_role;

drop trigger if exists book_files_updated_at on public.book_files;
create trigger book_files_updated_at
before update on public.book_files
for each row execute function public.issueboard_set_updated_at();
