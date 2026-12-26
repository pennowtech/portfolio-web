-- PORT-161: allow Markdown (.md) issue attachments.
-- Widens the same two layers 20260919130000_issueboard_review_fixes.sql set up:
-- the issueboard_attachments.mime_type check constraint and the private
-- bucket's allowed_mime_types. Keep both in step with
-- utils/issueboard/attachmentTypes.js (still no SVG). Additive only, so it is
-- safe to apply before or after the app deploy.

alter table public.issueboard_attachments
  drop constraint if exists issueboard_attachments_mime_type_check;

alter table public.issueboard_attachments
  add constraint issueboard_attachments_mime_type_check
  check (mime_type in (
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'application/pdf', 'text/plain', 'application/json', 'application/zip',
    'text/markdown'
  ));

update storage.buckets
  set allowed_mime_types = array[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'application/pdf', 'text/plain', 'application/json', 'application/zip',
    'text/markdown'
  ]
  where id = 'issueboard-private';
