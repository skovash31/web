-- Idle Tube video storage. Paste into the Supabase SQL Editor and press Run.
-- Safe to run again. People sign in with Firebase, so the checks read the Firebase token.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('idle-tube', 'idle-tube', true, 52428800,
  array['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg', 'video/x-m4v', 'image/jpeg'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Everyone can watch (public bucket). Each account can only touch its own five places.
drop policy if exists "Idle Tube: own videos" on storage.objects;
create policy "Idle Tube: own videos" on storage.objects for all to anon, authenticated
using (
  bucket_id = 'idle-tube'
  and (select auth.jwt()->>'iss') = 'https://securetoken.google.com/bird-quest-x'
  and (storage.foldername(name))[1] = (select auth.jwt()->>'sub')
)
with check (
  bucket_id = 'idle-tube'
  and (select auth.jwt()->>'iss') = 'https://securetoken.google.com/bird-quest-x'
  and name ~ '^[A-Za-z0-9]+/[1-5]([.]jpg)?$'
  and (storage.foldername(name))[1] = (select auth.jwt()->>'sub')
);

-- The Owner and CoOwners can see and delete any video file. Deleting needs both.
drop policy if exists "Idle Tube: staff select" on storage.objects;
create policy "Idle Tube: staff select" on storage.objects for select to anon, authenticated
using (
  bucket_id = 'idle-tube'
  and (select auth.jwt()->>'iss') = 'https://securetoken.google.com/bird-quest-x'
  and (select auth.jwt()->>'email_verified') = 'true'
  and (select auth.jwt()->>'email') in ('OWNER_EMAIL', 'COOWNER_EMAIL_1', 'COOWNER_EMAIL_2')
);
drop policy if exists "Idle Tube: staff delete" on storage.objects;
create policy "Idle Tube: staff delete" on storage.objects for delete to anon, authenticated
using (
  bucket_id = 'idle-tube'
  and (select auth.jwt()->>'iss') = 'https://securetoken.google.com/bird-quest-x'
  and (select auth.jwt()->>'email_verified') = 'true'
  and (select auth.jwt()->>'email') in ('OWNER_EMAIL', 'COOWNER_EMAIL_1', 'COOWNER_EMAIL_2')
);
