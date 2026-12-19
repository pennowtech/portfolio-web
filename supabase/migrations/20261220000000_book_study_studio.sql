-- Personal Study Books & AI Study Studio chapters.
-- Extends books_library with book_kind ('library' | 'study_book') and adds
-- book_study_chapters for structured, chapter-by-chapter study notes.

alter table public.books_library
  add column if not exists book_kind text not null default 'library'
  check (book_kind in ('library', 'study_book'));

create table if not exists public.book_study_chapters (
  id uuid primary key default gen_random_uuid(),
  book_id text not null references public.books_library(id) on delete cascade,
  position integer not null check (position >= 1),
  title text not null check (char_length(trim(title)) between 1 and 300),
  content_md text not null default '',
  sources jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists book_study_chapters_book_pos
  on public.book_study_chapters (book_id, position);

alter table public.book_study_chapters enable row level security;
revoke all on table public.book_study_chapters from anon, authenticated;
grant all on table public.book_study_chapters to service_role;

create trigger book_study_chapters_updated_at
before update on public.book_study_chapters
for each row execute function public.issueboard_set_updated_at();
