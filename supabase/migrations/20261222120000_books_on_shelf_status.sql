-- "On shelf" (status 'shelved'): a book that is in the library with no reading plans yet. It
-- becomes the default for newly added books instead of 'queued', which now means only what it
-- says -- picked to read next. Moving today's queued books over is a separate migration
-- (20261222120100_books_queued_to_shelved.sql), run once the code that knows 'shelved' is live,
-- since the database is shared with the deployed site.
alter table public.books_library drop constraint books_library_status_check;
alter table public.books_library
  add constraint books_library_status_check
  check (status in ('wishlist', 'shelved', 'queued', 'reading', 'completed', 'reference'));
