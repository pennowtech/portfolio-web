-- Collections replace the fixed 5-value shelf enum: the reader can add, rename, reorder and
-- delete their own, and move books between them. "Wishlist" was never really a collection --
-- every book already carries a reading `status`, and wishlist is one of its values -- so it is
-- dropped here; any book shelved there moves to a real collection, best-guessed from its text,
-- and keeps (or gets) status = 'wishlist' so it still surfaces by status.
create table public.book_collections (
  id text primary key,
  label text not null check (char_length(btrim(label)) between 1 and 80),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.book_collections (id, label, sort_order) values
  ('technical', 'Tech & Architecture', 1),
  ('philosophy', 'Philosophy & Mind', 2),
  ('fiction', 'Fiction & Sci-Fi', 3),
  ('business', 'Product & Leadership', 4);

update public.books_library set status = 'wishlist' where shelf = 'wishlist' and status <> 'wishlist';

update public.books_library
set shelf = case
  when lower(coalesce(genre, '') || ' ' || title || ' ' || coalesce(description, ''))
    ~ '(program|software|comput|engineer|algorithm|data|system|code|devops|cloud|architect|machine learning|\yai\y|network|security|linux|python|java)'
    then 'technical'
  when lower(coalesce(genre, '') || ' ' || title || ' ' || coalesce(description, ''))
    ~ '(fiction|novel|fantasy|thriller|mystery|romance|science fiction|sci-fi|stories|poetry|drama)'
    then 'fiction'
  when lower(coalesce(genre, '') || ' ' || title || ' ' || coalesce(description, ''))
    ~ '(business|leader|manage|econom|finance|invest|market|startup|entrepreneur|strategy|product|career|negotiat)'
    then 'business'
  else 'philosophy'
end
where shelf = 'wishlist';

alter table public.books_library drop constraint books_library_shelf_check;
alter table public.books_library
  add constraint books_library_shelf_fkey foreign key (shelf) references public.book_collections (id) on delete restrict;

alter table public.book_collections enable row level security;
revoke all on table public.book_collections from anon, authenticated;
grant all on table public.book_collections to service_role;

create index book_collections_sort on public.book_collections (sort_order, label);

create trigger book_collections_updated_at
before update on public.book_collections
for each row execute function public.issueboard_set_updated_at();
