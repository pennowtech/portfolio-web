-- Cloudflare R2 cloud storage columns for books_library.
-- Enables uploading local books to private R2 storage, renaming them in cloud,
-- and reading/syncing annotations across multiple devices.

alter table public.books_library
  add column if not exists cloud_key text,
  add column if not exists cloud_file_name text,
  add column if not exists cloud_file_size bigint,
  add column if not exists cloud_provider text,
  add column if not exists cloud_uploaded_at timestamptz;

create index if not exists books_library_cloud_key
  on public.books_library (cloud_key)
  where cloud_key is not null;
