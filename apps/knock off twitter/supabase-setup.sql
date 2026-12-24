-- Idle Chatter: shared notes, likes, follows and friends.
-- Paste all of this into Supabase > SQL Editor and press Run. Safe to run again.
-- It uses the same Supabase project as Idle Tube. People sign in with the site
-- account (Firebase), so every check reads the Firebase token.

-- Who is asking: their Firebase user id, or null for guests and anything else.
create or replace function public.chatter_me() returns text language sql stable as $$
  select case when auth.jwt()->>'iss' = 'https://securetoken.google.com/bird-quest-x' then auth.jwt()->>'sub' end
$$;
-- The Owner and CoOwners: a verified email whose one-way code is in this list
-- (the same codes IDLE OS and Idle Tube use, so no emails are written here).
create or replace function public.chatter_staff() returns boolean language sql stable as $$
  select public.chatter_me() is not null
    and auth.jwt()->>'email_verified' = 'true'
    and encode(sha256(convert_to('idleos:' || lower(trim(auth.jwt()->>'email')), 'UTF8')), 'hex') in (
      'bb76fafa3d5cd9397a18faacfde7f4237f5d1c0201e62118b549f8d1c3e5fbb3',
      'c4df231c9c7d527818f08586b223fddf965771a84187ac930483c2ee5b226339',
      'f9161ea75107a674febeddf2155b18357f6d0af54afb93496522f7441ed409b0')
$$;
create or replace function public.chatter_now() returns bigint language sql stable as $$
  select (extract(epoch from clock_timestamp()) * 1000)::bigint
$$;

-- ---------- tables ----------
create table if not exists public.chatter_profiles (
  uid text primary key default public.chatter_me(),
  handle text not null unique check (handle ~ '^[a-z0-9_]{3,20}$'),
  name text not null check (char_length(name) between 1 and 40),
  bio text not null default '' check (char_length(bio) <= 160),
  color text not null check (color ~ '^#[0-9a-f]{6}$'),
  photo bigint,
  seen_at bigint not null default 0,
  at bigint not null default public.chatter_now()
);
create table if not exists public.chatter_posts (
  id bigint primary key,
  uid text not null references public.chatter_profiles (uid) on delete cascade,
  parent_id bigint references public.chatter_posts (id) on delete set null,
  is_reply boolean not null default false,
  body text not null default '' check (char_length(body) <= 300),
  images jsonb not null default '[]' check (jsonb_typeof(images) = 'array' and jsonb_array_length(images) <= 4),
  at bigint not null default public.chatter_now()
);
create index if not exists chatter_posts_at on public.chatter_posts (at desc);

create table if not exists public.chatter_likes (
  post_id bigint not null references public.chatter_posts (id) on delete cascade,
  uid text not null references public.chatter_profiles (uid) on delete cascade,
  at bigint not null default public.chatter_now(),
  primary key (post_id, uid)
);
create table if not exists public.chatter_echoes (like public.chatter_likes including all);
create table if not exists public.chatter_saves (like public.chatter_likes including all);
alter table public.chatter_echoes drop constraint if exists chatter_echoes_post_fk, add constraint chatter_echoes_post_fk foreign key (post_id) references public.chatter_posts (id) on delete cascade;
alter table public.chatter_echoes drop constraint if exists chatter_echoes_uid_fk, add constraint chatter_echoes_uid_fk foreign key (uid) references public.chatter_profiles (uid) on delete cascade;
alter table public.chatter_saves drop constraint if exists chatter_saves_post_fk, add constraint chatter_saves_post_fk foreign key (post_id) references public.chatter_posts (id) on delete cascade;
alter table public.chatter_saves drop constraint if exists chatter_saves_uid_fk, add constraint chatter_saves_uid_fk foreign key (uid) references public.chatter_profiles (uid) on delete cascade;

create table if not exists public.chatter_follows (
  from_uid text not null references public.chatter_profiles (uid) on delete cascade,
  to_uid text not null references public.chatter_profiles (uid) on delete cascade,
  at bigint not null default public.chatter_now(),
  primary key (from_uid, to_uid),
  check (from_uid <> to_uid)
);
-- A friendship is one row: a request until the other person accepts it.
create table if not exists public.chatter_friends (
  from_uid text not null references public.chatter_profiles (uid) on delete cascade,
  to_uid text not null references public.chatter_profiles (uid) on delete cascade,
  accepted boolean not null default false,
  at bigint not null default public.chatter_now(),
  accepted_at bigint,
  primary key (from_uid, to_uid),
  check (from_uid <> to_uid)
);

-- ---------- the server sets the times, so nobody can pin a note to the top ----------
create or replace function public.chatter_stamp() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.at := public.chatter_now();
    if tg_table_name = 'chatter_posts' then new.is_reply := new.parent_id is not null; end if;
    if tg_table_name = 'chatter_friends' then new.accepted := false; new.accepted_at := null; end if;
    if tg_table_name = 'chatter_profiles' then new.seen_at := 0; end if;
  else
    new.at := old.at;
    if tg_table_name = 'chatter_profiles' then
      new.uid := old.uid;
      new.seen_at := least(greatest(new.seen_at, old.seen_at), public.chatter_now());
    end if;
    if tg_table_name = 'chatter_friends' then
      new.from_uid := old.from_uid; new.to_uid := old.to_uid;
      if new.accepted and not old.accepted then new.accepted_at := public.chatter_now();
      else new.accepted := old.accepted; new.accepted_at := old.accepted_at; end if;
    end if;
  end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['chatter_profiles','chatter_posts','chatter_likes','chatter_echoes','chatter_saves','chatter_follows','chatter_friends'] loop
    execute format('drop trigger if exists stamp on public.%I', t);
    execute format('create trigger stamp before insert or update on public.%I for each row execute function public.chatter_stamp()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update, delete on public.%I to anon, authenticated', t);
  end loop;
end $$;

-- ---------- who can do what ----------
-- Everyone can read everything except saves. People can only add, change and
-- remove their own things. (Firebase tokens can arrive as "anon", so the rules
-- name both roles and check the token themselves.)
drop policy if exists "read" on public.chatter_profiles;
create policy "read" on public.chatter_profiles for select to anon, authenticated using (true);
drop policy if exists "make own" on public.chatter_profiles;
create policy "make own" on public.chatter_profiles for insert to anon, authenticated with check (uid = public.chatter_me());
drop policy if exists "edit own" on public.chatter_profiles;
create policy "edit own" on public.chatter_profiles for update to anon, authenticated using (uid = public.chatter_me()) with check (uid = public.chatter_me());
drop policy if exists "delete own" on public.chatter_profiles;
create policy "delete own" on public.chatter_profiles for delete to anon, authenticated using (uid = public.chatter_me());

drop policy if exists "read" on public.chatter_posts;
create policy "read" on public.chatter_posts for select to anon, authenticated using (true);
drop policy if exists "post own" on public.chatter_posts;
create policy "post own" on public.chatter_posts for insert to anon, authenticated with check (uid = public.chatter_me());
drop policy if exists "delete own" on public.chatter_posts;
create policy "delete own" on public.chatter_posts for delete to anon, authenticated using (uid = public.chatter_me() or public.chatter_staff());

do $$ declare t text; begin
  foreach t in array array['chatter_likes','chatter_echoes','chatter_saves'] loop
    execute format('drop policy if exists "read" on public.%I', t);
    execute format('create policy "read" on public.%I for select to anon, authenticated using (%s)', t,
      case when t = 'chatter_saves' then 'uid = public.chatter_me()' else 'true' end);
    execute format('drop policy if exists "add own" on public.%I', t);
    execute format('create policy "add own" on public.%I for insert to anon, authenticated with check (uid = public.chatter_me())', t);
    execute format('drop policy if exists "remove own" on public.%I', t);
    execute format('create policy "remove own" on public.%I for delete to anon, authenticated using (uid = public.chatter_me())', t);
  end loop;
end $$;

drop policy if exists "read" on public.chatter_follows;
create policy "read" on public.chatter_follows for select to anon, authenticated using (true);
drop policy if exists "follow" on public.chatter_follows;
create policy "follow" on public.chatter_follows for insert to anon, authenticated with check (from_uid = public.chatter_me());
drop policy if exists "unfollow" on public.chatter_follows;
create policy "unfollow" on public.chatter_follows for delete to anon, authenticated using (from_uid = public.chatter_me());

drop policy if exists "read" on public.chatter_friends;
create policy "read" on public.chatter_friends for select to anon, authenticated using (true);
drop policy if exists "ask" on public.chatter_friends;
create policy "ask" on public.chatter_friends for insert to anon, authenticated with check (from_uid = public.chatter_me());
drop policy if exists "accept" on public.chatter_friends;
create policy "accept" on public.chatter_friends for update to anon, authenticated using (to_uid = public.chatter_me()) with check (to_uid = public.chatter_me());
drop policy if exists "unfriend" on public.chatter_friends;
create policy "unfriend" on public.chatter_friends for delete to anon, authenticated using (public.chatter_me() in (from_uid, to_uid));

-- ---------- pictures ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('idle-chatter', 'idle-chatter', true, 5242880, array['image/webp', 'image/gif', 'image/png', 'image/jpeg'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Everyone can see pictures (public bucket). Each account can only add or remove
-- files in its own folder.
drop policy if exists "Idle Chatter: own pictures" on storage.objects;
create policy "Idle Chatter: own pictures" on storage.objects for all to anon, authenticated
using (
  bucket_id = 'idle-chatter'
  and (storage.foldername(name))[1] = public.chatter_me()
)
with check (
  bucket_id = 'idle-chatter'
  and name ~ '^[A-Za-z0-9]+/[0-9]{1,16}$'
  and (storage.foldername(name))[1] = public.chatter_me()
);
-- The Owner and CoOwners can delete any picture (when they delete someone's note).
drop policy if exists "Idle Chatter: staff delete" on storage.objects;
create policy "Idle Chatter: staff delete" on storage.objects for delete to anon, authenticated
using (bucket_id = 'idle-chatter' and public.chatter_staff());
