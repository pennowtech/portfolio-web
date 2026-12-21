-- Reader annotations: highlights (optionally with a note = an annotation),
-- free page/chapter notes, saved translations and looked-up words.
-- Keyed by the e-book file's content fingerprint (file_key) so they survive
-- renames and moves; linked to the library record when the file is saved there.
-- Server-only access through the service role, like the other admin tables.

create table if not exists public.book_annotations (
  id uuid primary key default gen_random_uuid(),
  file_key text not null check (char_length(file_key) between 1 and 200),
  book_id text references public.books_library (id) on delete set null,
  kind text not null check (kind in ('highlight', 'note', 'translation', 'word')),
  color text check (color is null or color in ('yellow', 'green', 'blue', 'pink', 'purple')),
  -- { format: 'epub'|'pdf', entry?|page?, start?, end?, prefix?, suffix? }
  location jsonb not null default '{}'::jsonb check (jsonb_typeof(location) = 'object'),
  quote text not null default '' check (char_length(quote) <= 5000),
  note text not null default '' check (char_length(note) <= 20000),
  -- AI result for translations / word meanings (provider, model, target language, ...)
  ai jsonb not null default '{}'::jsonb check (jsonb_typeof(ai) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists book_annotations_file on public.book_annotations (file_key, created_at);
create index if not exists book_annotations_book on public.book_annotations (book_id) where book_id is not null;
create index if not exists book_annotations_words on public.book_annotations (created_at desc) where kind = 'word';

alter table public.book_annotations enable row level security;
revoke all on table public.book_annotations from anon, authenticated;
grant all on table public.book_annotations to service_role;

drop trigger if exists book_annotations_updated_at on public.book_annotations;
create trigger book_annotations_updated_at
before update on public.book_annotations
for each row execute function public.issueboard_set_updated_at();
