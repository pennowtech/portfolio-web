-- Where a book's digital file lives (folder, drive, Kindle, synced phone folder).
-- Written by the admin library scanner (/admin/books/scan) after the user
-- confirms the scan results; all columns are optional so physical books and
-- rows created before this migration are unaffected.

alter table public.books_library
  add column if not exists location text not null default '',
  add column if not exists file_path text,
  add column if not exists file_name text,
  add column if not exists file_size bigint check (file_size is null or file_size >= 0),
  add column if not exists file_format text,
  add column if not exists file_hash text,
  add column if not exists file_source text,
  add column if not exists file_scanned_at timestamptz;

create index if not exists books_library_file_path on public.books_library (file_path) where file_path is not null;
create index if not exists books_library_file_hash on public.books_library (file_hash) where file_hash is not null;
